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
import { purgeProject } from "../../project/domain/purge";
import { usageByUser, userOverview, userWorkTasks } from "../domain/userReport";
import { getPolicy, normalizePolicy, PERIODS, Period, setPolicy } from "../../ai_gateway/domain/userPolicy";

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

/** Admin dashboard and system information (the admin panel calls these; all need the ADMIN role). */
export default function initAdminRoute(): express.Router {
  const router = express.Router();
  router.use(requireAuthorizedUser, requireRole("ADMIN"));

  router.get("/dashboard/stats", wrap(async (_req, res) => {
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
    const [totalUsers, activeUsers, newUsers, admins, projects, trashed, usecases, testcases, apiKeys, activeKeys] = await Promise.all([
      User.countDocuments({}), User.countDocuments({ status: { $ne: "INACTIVE" } }), User.countDocuments({ created_at: { $gte: weekAgo } }),
      User.countDocuments({ system_role: "ADMIN" }), Project.countDocuments({ "status.is_trashed": { $ne: true } }),
      Project.countDocuments({ "status.is_trashed": true }), Usecase.countDocuments({}), Testcase.countDocuments({}),
      ApiKey.countDocuments({}), ApiKey.countDocuments({ is_active: true } as any).catch(() => 0),
    ]);
    res.json({ success: true, data: { users: { total: totalUsers, active: activeUsers, inactive: totalUsers - activeUsers, admins, newLast7Days: newUsers },
      projects: { active: projects, trashed }, usecases, testcases, apiKeys: { total: apiKeys, active: activeKeys } } });
  }));

  router.get("/dashboard/activities", wrap(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const rows = await LogModel.find({}).sort({ created_at: -1 }).limit(limit).populate("user_id", "name email").lean();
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
    const filter: Record<string, unknown> = {};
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

  router.post("/projects/:id/trash", wrap(async (req, res) => {
    const project: any = await findProject(req.params.id);
    if (!project) return void res.status(404).json({ success: false, message: "Không tìm thấy dự án" });
    if (project.status?.is_trashed) return void res.json({ success: true });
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
    const purged = await purgeProject(project._id);
    await projectLog(req, project, "delete_project", `Quản trị viên xoá vĩnh viễn dự án ${project.name}`);
    res.json({ success: true, data: purged });
  }));

  // Người dùng: mức dùng theo kỳ (bảng), tổng quan một người, task ở Công việc, chính sách AI riêng
  const userParam = async (req: Request, res: Response) => {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id) || !(await User.exists({ _id: id }))) { res.status(404).json({ success: false, message: "Không tìm thấy người dùng" }); return null; }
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
    const target: any = await User.findById(id).select("email").lean();
    await LogModel.create({ user_id: (req as any).getSubject?.() ?? null, action: "update_user", target_id: id, target_type: "system", level: "info", details: { message: `Cập nhật giới hạn AI của ${target?.email ?? id}`, after: saved } } as any).catch((e: any) => logger.warn(`[admin] không ghi được nhật ký: ${e?.message}`));
    res.json({ success: true, data: saved });
  }));

  return router;
}
