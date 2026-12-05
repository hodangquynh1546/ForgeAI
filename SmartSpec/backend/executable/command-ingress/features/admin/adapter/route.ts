import { assignPlan, createPlan, deletePlan, getPricing, listPlans, markCustom, normalizePlan, quotePrice, setPricing, updatePlan } from "../domain/plans";
import { adminUserIds } from "../../log/domain/service";
import logger from "../../../../../lib/logger";
import express, { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import os from "os";
import User from "../../../../../internal/model/user";
import Project from "../../../../../internal/model/project";
import Usecase from "../../../../../internal/model/usecase";
import Testcase from "../../../../../internal/model/testcase";
import ApiKey from "../../../../../internal/model/api_key";
import LogModel from "../../../../../internal/model/log";
import CoreOutbox from "../../../../../internal/model/core_outbox";
import { enqueueEverything, eventsEnabled } from "../../core/events";
import { requireAuthorizedUser, requireRole } from "../../../middlewares/auth";
import env from "../../../utils/env";
import { workhubSyncService } from "../../workhub/domain/service";
import { bridgeClient } from "../../workhub/domain/bridge.client";
import { workAccounts } from "../../core/workClient";
import { syncAvatarToWork } from "../../core/avatarSync";
import { purgeProject } from "../../project/domain/purge";
import { projectBusyReason } from "../../../shared/projectActivity";
import { usageByUser, userOverview, userWorkTasks } from "../domain/userReport";
import { getPolicy, normalizePolicy, PERIODS, Period, setPolicy } from "../../ai_gateway/domain/userPolicy";
import { dashboardCharts, getBilling, normalizeBilling, setBilling } from "../domain/finance";
import { normalizeMaxProjects } from "../../../shared/projectQuota";

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

/**
 * Số use case / test case thật của hệ thống: chỉ đếm trong phiên bản hiện tại của các dự án chưa vào thùng rác.
 * Mỗi phiên bản giữ một bản sao đầy đủ (sửa bản đã chốt nhân bản mọi use case sang bản nháp), nên đếm cả collection
 * làm tổng tăng gấp đôi, gấp ba theo số phiên bản (lỗi thấy rõ khi hai người cùng làm một dự án).
 */
async function specTotals(): Promise<[number, number]> {
  const projects = await Project.find({ "status.is_trashed": { $ne: true }, current_version: { $ne: null } }).select("current_version").lean();
  const versions = projects.map((p: any) => p.current_version).filter(Boolean);
  if (!versions.length) return [0, 0];
  return Promise.all([Usecase.countDocuments({ version_id: { $in: versions } }), Testcase.countDocuments({ version_id: { $in: versions } })]);
}

/** Admin dashboard and system information (the admin panel calls these; all need the ADMIN role). */
/** Cache trạng thái liên kết Công việc cho trang Người dùng (GET /workhub-links). */
const LINK_TTL_MS = 60_000;
const linkCache = new Map<string, { value: { linked: boolean; email?: string }; until: number }>();

export default function initAdminRoute(): express.Router {
  const router = express.Router();
  router.use(requireAuthorizedUser, requireRole("ADMIN"));

  const NOT_ADMIN = { system_role: { $ne: "ADMIN" } } as const; // tài khoản quản trị không tính là người dùng
  router.get("/dashboard/stats", wrap(async (_req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const [totalUsers, activeUsers, newUsers, admins, projects, trashed, usecases, testcases, apiKeys, activeKeys] = await Promise.all([
      User.countDocuments(NOT_ADMIN), User.countDocuments({ ...NOT_ADMIN, status: { $ne: "INACTIVE" } }), User.countDocuments({ ...NOT_ADMIN, created_at: { $gte: weekAgo } }),
      User.countDocuments({ system_role: "ADMIN" }), Project.countDocuments({ "status.is_trashed": { $ne: true } }),
      Project.countDocuments({ "status.is_trashed": true }), ...(await specTotals()),
      ApiKey.countDocuments({}), ApiKey.countDocuments({ is_active: true } as any).catch(() => 0),
    ]);
    res.json({ success: true, data: { users: { total: totalUsers, active: activeUsers, inactive: totalUsers - activeUsers, admins, newLast7Days: newUsers },
      projects: { active: projects, trashed }, usecases, testcases, apiKeys: { total: apiKeys, active: activeKeys } } });
  }));

  // Biểu đồ trang Tổng quan: doanh thu/chi phí AI/lợi nhuận theo tháng, tăng trưởng, AI theo ngày và theo tính năng.
  router.get("/dashboard/charts", wrap(async (req, res) => {
    res.json({ success: true, data: await dashboardCharts(Number(req.query.months) || 12) });
  }));

  // Cài đặt doanh thu: đơn vị tiền, giá thuê bao/tháng mặc định, tỷ giá USD.
  router.get("/billing", wrap(async (_req, res) => { res.json({ success: true, data: await getBilling() }); }));
  router.put("/billing", wrap(async (req: any, res) => {
    const v = normalizeBilling(req.body);
    if (v.error) return void res.status(400).json({ success: false, message: v.error });
    res.json({ success: true, data: await setBilling(v.value!, String(req.getSubject?.() ?? "")) });
  }));

  // Giới hạn dự án + giá thuê bao từng tài khoản (danh sách: kèm số dự án đang làm việc).
  router.get("/accounts", wrap(async (_req, res) => {
    const [users, used] = await Promise.all([
      User.find(NOT_ADMIN).select("max_projects monthly_price plan_id").lean(),
      Project.aggregate([
        { $match: { "status.is_trashed": { $ne: true } } },
        { $project: { ids: { $setUnion: [["$owner_id"], { $map: { input: { $filter: { input: "$members", as: "m", cond: { $eq: ["$$m.status", "accepted"] } } }, as: "m", in: "$$m.user_id" } }] } } },
        { $unwind: "$ids" }, { $group: { _id: "$ids", n: { $sum: 1 } } },
      ]),
    ]);
    const count = new Map(used.map((r: any) => [String(r._id), r.n]));
    res.json({ success: true, data: users.map((u: any) => ({ id: String(u._id), maxProjects: u.max_projects ?? null, monthlyPrice: u.monthly_price ?? null, planId: u.plan_id ? String(u.plan_id) : null, projectsUsed: count.get(String(u._id)) ?? 0 })) });
  }));
  router.put("/users/:id/account", wrap(async (req: any, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return void res.status(400).json({ success: false, message: "Tài khoản không hợp lệ" });
    const user: any = await User.findOne({ _id: req.params.id, ...NOT_ADMIN }).select("name email max_projects monthly_price").lean();
    if (!user) return void res.status(404).json({ success: false, message: "Không tìm thấy người dùng" });
    const max = normalizeMaxProjects(req.body?.maxProjects);
    if (max.error) return void res.status(400).json({ success: false, message: max.error });
    const $set: any = {};
    if (max.value !== undefined) $set.max_projects = max.value;
    if (req.body?.monthlyPrice !== undefined) {
      const p = req.body.monthlyPrice === null || req.body.monthlyPrice === "" ? null : Number(req.body.monthlyPrice);
      if (p !== null && (!Number.isFinite(p) || p < 0)) return void res.status(400).json({ success: false, message: "Giá thuê bao phải là số không âm (để trống = theo giá mặc định)" });
      $set.monthly_price = p;
    }
    const fmt = (v: any, unit = "") => (v === null || v === undefined ? "không giới hạn" : `${v}${unit}`);
    const parts = [];
    if ("max_projects" in $set && $set.max_projects !== (user.max_projects ?? null)) parts.push(`số dự án tối đa ${fmt(user.max_projects)} → ${fmt($set.max_projects)}`);
    if ("monthly_price" in $set && $set.monthly_price !== (user.monthly_price ?? null)) parts.push(`giá thuê bao ${user.monthly_price ?? "mặc định"} → ${$set.monthly_price ?? "mặc định"}`);
    // sửa riêng giá/số dự án (có thay đổi thật) → tài khoản thành Tuỳ chỉnh (không còn theo gói)
    if (parts.length) $set.plan_id = null;
    if (Object.keys($set).length) await User.updateOne({ _id: req.params.id }, { $set });
    if (parts.length) {
      await LogModel.create({ user_id: req.getSubject?.() ?? null, action: "update_user", target_id: user._id, target_type: "user", level: "info",
        details: { message: `Quản trị viên đổi ${parts.join(", ")} của ${user.name || user.email}` } } as any).catch(() => undefined);
    }
    res.json({ success: true, data: { maxProjects: $set.max_projects ?? user.max_projects ?? null, monthlyPrice: "monthly_price" in $set ? $set.monthly_price : user.monthly_price ?? null } });
  }));

  router.get("/dashboard/activities", wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    // hoạt động của quản trị viên không hiện (cũng không còn được ghi, xem LogService.createLog)
    const rows = await LogModel.find({ user_id: { $nin: await adminUserIds() } }).sort({ created_at: -1 }).limit(limit).populate("user_id", "name email").lean();
    res.json({ success: true, data: rows });
  }));

  router.get("/system/info", wrap(async (_req, res) => {
    const mem = process.memoryUsage();
    res.json({ success: true, data: {
      node: process.version, platform: `${os.platform()} ${os.arch()}`, uptimeSeconds: Math.round(process.uptime()),
      memoryMb: { rss: Math.round(mem.rss / 1048576), heapUsed: Math.round(mem.heapUsed / 1048576) },
      mongo: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
      mode: env.DEV ? "development" : "production", workhubIntegration: env.WORKHUB_ENABLED,
    } });
  }));

  // Sự kiện Lõi → Công việc: trạng thái hàng đợi và đồng bộ lại toàn bộ (sau khi gộp dữ liệu).
  router.get("/core-events", wrap(async (_req, res) => {
    const [pending, failing, sentLastDay] = await Promise.all([
      CoreOutbox.countDocuments({ pending: true }), CoreOutbox.countDocuments({ pending: true, attempts: { $gt: 0 } }),
      CoreOutbox.countDocuments({ pending: false, sent_at: { $gte: new Date(Date.now() - 86_400_000) } }),
    ]);
    const errors = await CoreOutbox.find({ pending: true, attempts: { $gt: 0 } }).sort({ attempts: -1 }).limit(20).lean();
    res.json({ success: true, data: { enabled: eventsEnabled(), pending, failing, sentLastDay, errors } });
  }));
  router.post("/core-events/resync", wrap(async (_req, res) => {
    if (!eventsEnabled()) return void res.status(409).json({ success: false, code: "CORE_EVENTS_DISABLED", message: "Chưa bật CORE_EVENTS_ENABLED / INTEGRATION_KEY" });
    res.json({ success: true, data: await enqueueEverything() });
  }));

  router.get("/system/logs", wrap(async (req, res) => {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const filter: Record<string, unknown> = { user_id: { $nin: await adminUserIds() } };
    if (typeof req.query.level === "string") filter.level = req.query.level;
    if (typeof req.query.action === "string") filter.action = req.query.action;
    const [rows, total] = await Promise.all([
      LogModel.find(filter).sort({ created_at: -1 }).skip((page - 1) * limit).limit(limit).lean(), LogModel.countDocuments(filter),
    ]);
    res.json({ success: true, data: { logs: rows, total, page, limit } });
  }));

  // Dự án: quản trị viên đưa vào thùng rác / khôi phục / xoá vĩnh viễn (chỉ dự án đã ở thùng rác). Ghi nhật ký thay mặt admin.
  const projectLog = async (req: any, project: any, action: "delete_project" | "restore_project", message: string) => {
    await LogModel.create({ user_id: req.getSubject?.() ?? null, project_id: project._id, action, target_id: project._id, target_type: "project", level: "warning", details: { message } } as any).catch((e: any) => logger.warn(`[admin] không ghi được nhật ký: ${e?.message}`));
  };
  const findProject = async (id: string) => (mongoose.Types.ObjectId.isValid(id) ? Project.findById(id) : null);

  // ---------------------------------------------------------------- thành viên dự án do quản trị viên gán
  // Quản trị viên không tạo/không làm việc trong dự án, nhưng gán được tài khoản vào dự án có sẵn: thêm thẳng (vào luôn,
  // không cần chấp nhận lời mời), đổi vai trò, gỡ ra. Không gán/đổi được chủ dự án; không gán tài khoản quản trị.
  const MEMBER_ROLES = ["editor", "viewer"];
  // danh sách dự án trên web của người được thêm/gỡ tự cập nhật
  const notifyProjects = (userId: string) =>
    import("../../../socket").then(({ io }) => io?.to(`user_${userId}`).emit("projects_changed", { by: "admin", at: Date.now() })).catch(() => undefined);
  const ROLE_VI: Record<string, string> = { editor: "người chỉnh sửa", viewer: "người xem" };
  const memberLog = async (req: any, project: any, action: "invite_member" | "change_member_role" | "remove_member", message: string) => {
    await LogModel.create({ user_id: req.getSubject?.() ?? null, project_id: project._id, action, target_id: project._id, target_type: "member", level: "info", details: { message } } as any)
      .catch((e: any) => logger.warn(`[admin] không ghi được nhật ký: ${e?.message}`));
  };
  router.patch("/projects/:id/members/:userId", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    const role = String(req.body?.role ?? "");
    if (!MEMBER_ROLES.includes(role)) return void res.status(400).json({ success: false, message: "Vai trò phải là người chỉnh sửa hoặc người xem" });
    const m = project.members.find((x: any) => String(x.user_id) === req.params.userId);
    if (!m || m.role === "owner") return void res.status(404).json({ success: false, message: "Không tìm thấy thành viên (chủ dự án không đổi vai trò được)" });
    m.role = role;
    await project.save();
    workhubSyncService.schedule(String(project._id));
    const u: any = await User.findById(req.params.userId).select("name email").lean();
    await memberLog(req, project, "change_member_role", `Quản trị viên đổi vai trò của ${u?.name || u?.email || "thành viên"} trong ${project.name} thành ${ROLE_VI[role]}`);
    res.json({ success: true });
  }));

  router.delete("/projects/:id/members/:userId", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    const m = project.members.find((x: any) => String(x.user_id) === req.params.userId);
    if (!m || m.role === "owner" || String(project.owner_id) === req.params.userId) return void res.status(404).json({ success: false, message: "Không tìm thấy thành viên (không gỡ được chủ dự án)" });
    project.members = project.members.filter((x: any) => String(x.user_id) !== req.params.userId);
    await project.save();
    workhubSyncService.schedule(String(project._id));
    const u: any = await User.findById(req.params.userId).select("name email").lean();
    await memberLog(req, project, "remove_member", `Quản trị viên gỡ ${u?.name || u?.email || "thành viên"} khỏi dự án ${project.name}`);
    notifyProjects(req.params.userId);
    res.json({ success: true });
  }));

  router.post("/projects/:id/trash", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    if (project.status?.is_trashed) return void res.json({ success: true });
    const busy = await projectBusyReason(String(project._id));
    if (busy) return void res.status(409).json({ success: false, message: busy });
    project.status = { ...(project.status?.toObject?.() ?? project.status ?? {}), is_trashed: true, trashed_at: new Date(), delete_after_days: project.status?.delete_after_days ?? 30 };
    await project.save();
    workhubSyncService.projectTrashed(String(project._id));
    await projectLog(req, project, "delete_project", `Quản trị viên đưa dự án ${project.name} vào thùng rác`);
    res.json({ success: true });
  }));

  router.post("/projects/:id/restore", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    if (!project.status?.is_trashed) return void res.json({ success: true });
    project.status.is_trashed = false;
    project.status.trashed_at = null;
    await project.save();
    workhubSyncService.projectRestored(String(project._id));
    await projectLog(req, project, "restore_project", `Quản trị viên khôi phục dự án ${project.name}`);
    res.json({ success: true });
  }));

  router.delete("/projects/:id", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    if (!project.status?.is_trashed) return void res.status(409).json({ success: false, message: "Chỉ xoá vĩnh viễn được dự án đã ở thùng rác" });
    const busy = await projectBusyReason(String(project._id));
    if (busy) return void res.status(409).json({ success: false, message: busy });
    const purged = await purgeProject(project._id);
    await projectLog(req, project, "delete_project", `Quản trị viên xoá vĩnh viễn dự án ${project.name}`);
    res.json({ success: true, data: purged });
  }));

  // Người dùng: mức dùng theo kỳ (bảng), tổng quan một người, task ở Công việc, chính sách AI riêng
  const userParam = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id) || !(await User.exists({ _id: id, ...NOT_ADMIN }))) { res.status(404).json({ success: false, message: "Không tìm thấy người dùng" }); return null; }
    return id;
  };
  router.get("/users-usage", wrap(async (req, res) => {
    const period = (PERIODS as readonly string[]).includes(String(req.query.period)) ? (String(req.query.period) as Period) : "month";
    res.json({ success: true, data: await usageByUser(period) });
  }));
  router.get("/users/:id/overview", wrap(async (req, res) => {
    const id = await userParam(req, res); if (!id) return;
    res.json({ success: true, data: await userOverview(id, req.query.period) });
  }));
  router.get("/users/:id/work-tasks", wrap(async (req, res) => {
    const id = await userParam(req, res); if (!id) return;
    res.json({ success: true, data: await userWorkTasks(id, req.query.period) });
  }));
  router.get("/users/:id/ai-policy", wrap(async (req, res) => {
    const id = await userParam(req, res); if (!id) return;
    res.json({ success: true, data: await getPolicy(id) });
  }));
  router.put("/users/:id/ai-policy", wrap(async (req, res) => {
    const id = await userParam(req, res); if (!id) return;
    const { value, error } = normalizePolicy(req.body);
    if (error || !value) return void res.status(400).json({ success: false, message: error });
    if (value.projectIds.length && (await Project.countDocuments({ _id: { $in: value.projectIds } })) !== value.projectIds.length) {
      return void res.status(400).json({ success: false, message: "Có dự án không tồn tại" });
    }
    const saved = await setPolicy(id, value, (req as any).getSubject?.() ?? null);
    await markCustom(id); // sửa riêng giới hạn AI → Tuỳ chỉnh
    const target: any = await User.findById(id).select("name email").lean();
    await LogModel.create({ user_id: (req as any).getSubject?.() ?? null, action: "update_user", target_id: id, target_type: "system", level: "info", details: { message: `Cập nhật giới hạn AI của ${target?.name || target?.email || "người dùng"}`, after: saved } } as any).catch((e: any) => logger.warn(`[admin] không ghi được nhật ký: ${e?.message}`));
    res.json({ success: true, data: saved });
  }));

  // ---- Liên kết tài khoản với phân hệ Công việc (WorkHub) ----
  // Chế độ Bridge: hỏi Bridge từng tài khoản (song song tối đa 8). Chế độ Lõi: token Lõi dùng chung, không có liên kết riêng.
  // Mỗi lần mở trang Người dùng hỏi Bridge cho từng tài khoản: nhớ kết quả thành công 60 giây (lỗi không nhớ),
  // `?fresh=1` hỏi lại hết; "Mở khoá & đồng bộ" xoá mục của người đó.
  router.get("/workhub-links", wrap(async (req, res) => {
    if (!env.WORKHUB_ENABLED) return void res.json({ success: true, data: { mode: "core", links: {} } });
    const users = await User.find(NOT_ADMIN).select("_id").lean();
    const links: Record<string, { linked: boolean; email?: string; error?: string }> = {};
    const now = Date.now();
    if (req.query.fresh) linkCache.clear();
    const queue = users.map((u: any) => String(u._id)).filter((id) => {
      const hit = linkCache.get(id);
      if (hit && hit.until > now) { links[id] = hit.value; return false; }
      return true;
    });
    await Promise.all(Array.from({ length: Math.min(8, queue.length) }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        links[id] = await bridgeClient.userStatus(id).then((s) => {
          const value = { linked: !!s.linked, email: s.email };
          linkCache.set(id, { value, until: Date.now() + LINK_TTL_MS });
          return value;
        }, (e: any) => ({ linked: false, error: e?.message ?? "Bridge không phản hồi" }));
      }
    }));
    if (linkCache.size > 5000) for (const [k, v] of Array.from(linkCache.entries())) if (v.until <= now) linkCache.delete(k);
    res.json({ success: true, data: { mode: "bridge", links } });
  }));
  // "Mở khoá & đồng bộ": bỏ cờ khoá còn sót ở Công việc (tài khoản xoá rồi tạo lại), đồng bộ lại các dự án người này sở hữu,
  // đẩy lại ảnh đại diện. Liên kết tài khoản (cần mật khẩu) tự diễn ra ở lần đăng nhập tới của người dùng.
  router.post("/users/:id/workhub-resync", wrap(async (req: any, res) => {
    const id = await userParam(req, res); if (!id) return;
    linkCache.delete(id);
    const user: any = await User.findById(id).select("email name status").lean();
    let unlocked = false;
    if (user.status !== "INACTIVE") unlocked = await workAccounts.setLocked(id, user.email, false).then((r: any) => r?.ok !== false, () => false);
    const projects = await Project.find({ owner_id: id, "status.is_trashed": { $ne: true } }).select("_id").lean();
    for (const p of projects) workhubSyncService.schedule(String(p._id), id, 500);
    const avatar = await syncAvatarToWork(id, { force: true });
    const status = env.WORKHUB_ENABLED ? await bridgeClient.userStatus(id).catch(() => null) : null;
    await LogModel.create({ user_id: req.getSubject?.() ?? null, action: "update_user", target_id: id, target_type: "user", level: "info",
      details: { message: `Quản trị viên mở khoá & đồng bộ phần Công việc của ${user.name || user.email}` } } as any).catch(() => undefined);
    res.json({ success: true, data: { unlocked, projects: projects.length, avatar, linked: status ? !!status.linked : null, inactive: user.status === "INACTIVE" } });
  }));

  // ---- Gói tài khoản + bảng tính giá ----
  router.get("/plans", wrap(async (_req, res) => {
    const [plans, pricing] = await Promise.all([listPlans(), getPricing()]);
    res.json({ success: true, data: { plans, pricing } });
  }));
  router.post("/plans", wrap(async (req: any, res) => {
    const { value, error } = normalizePlan(req.body);
    if (!value) return void res.status(400).json({ success: false, message: error });
    res.status(201).json({ success: true, data: await createPlan(value, req.getSubject?.() ?? null) });
  }));
  router.put("/plans/:id", wrap(async (req: any, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return void res.status(400).json({ success: false, message: "Gói không hợp lệ" });
    const { value, error } = normalizePlan(req.body);
    if (!value) return void res.status(400).json({ success: false, message: error });
    const r = await updatePlan(req.params.id, value, req.getSubject?.() ?? null);
    if (!r) return void res.status(404).json({ success: false, message: "Không tìm thấy gói" });
    res.json({ success: true, data: r });
  }));
  router.delete("/plans/:id", wrap(async (req, res) => {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return void res.status(400).json({ success: false, message: "Gói không hợp lệ" });
    const r = await deletePlan(req.params.id);
    if (!r) return void res.status(404).json({ success: false, message: "Không tìm thấy gói" });
    res.json({ success: true, data: r });
  }));
  router.put("/pricing", wrap(async (req, res) => {
    const r = await setPricing(req.body);
    if (!r.value) return void res.status(400).json({ success: false, message: r.error });
    res.json({ success: true, data: r.value });
  }));
  router.post("/plans/quote", wrap(async (req, res) => {
    const { value, error } = normalizePlan({ ...req.body, name: "quote" });
    if (!value) return void res.status(400).json({ success: false, message: error });
    res.json({ success: true, data: quotePrice(value, await getPricing()) });
  }));
  router.put("/users/:id/plan", wrap(async (req: any, res) => {
    const id = await userParam(req, res); if (!id) return;
    const planId = req.body?.planId ? String(req.body.planId) : null;
    if (planId && !mongoose.Types.ObjectId.isValid(planId)) return void res.status(400).json({ success: false, message: "Gói không hợp lệ" });
    const r = await assignPlan(id, planId, req.getSubject?.() ?? null);
    if (!r) return void res.status(404).json({ success: false, message: "Không tìm thấy gói" });
    res.json({ success: true, data: r });
  }));

  return router;
}
