import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import { requireAuthorizedUser, requireRole } from "../../../middlewares/auth";
import Announcement from "../../../../../internal/model/announcement";
import ClientError from "../../../../../internal/model/client_error";
import LogModel from "../../../../../internal/model/log";
import User from "../../../../../internal/model/user";
import Project from "../../../../../internal/model/project";
import AccountPlan from "../../../../../internal/model/account_plan";
import logger from "../../../../../lib/logger";
import { systemHealth } from "../domain/health";
import { activeAnnouncementsFor, announcementDto, listClientErrors, normalizeAnnouncement, recordClientError, SystemError } from "../domain/service";

/**
 * /api/system — tiện ích vận hành.
 *   GET  /announcements           thông báo đang hiệu lực cho người dùng hiện tại (dải băng trên đầu web)
 *   POST /client-errors           trình duyệt báo lỗi JavaScript (gộp theo dấu vân tay)
 *   /admin/health                 tình trạng MongoDB, Redis, Công việc, Bridge, AI, email + lỗi 500 gần đây
 *   /admin/announcements          CRUD thông báo
 *   /admin/client-errors          danh sách lỗi giao diện
 *   /admin/export/users.csv       xuất danh sách người dùng
 */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch((e) => {
    if (e instanceof SystemError) return void res.status(e.status).json({ success: false, message: e.message });
    next(e);
  });
const me = (req: Request) => String((req as any).getSubject?.() ?? "");
const errorLimiter = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: (req) => me(req) || String(req.ip), message: { success: false, message: "Quá nhiều báo lỗi" } });
const audit = (req: Request, targetId: unknown, message: string, after?: unknown) =>
  LogModel.create({ user_id: me(req) || null, action: "update_user", target_id: targetId, target_type: "system", level: "info", details: { message, after } } as any)
    .catch((e: any) => logger.warn(`[system] không ghi được nhật ký: ${e?.message}`));

// CSV an toàn với Excel: bọc nháy, nhân đôi nháy, chặn công thức (=, +, -, @ ở đầu ô)
const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export default function initSystemRoute(): Router {
  const router = Router();
  router.use(requireAuthorizedUser);

  router.get("/announcements", wrap(async (req, res) => res.json({ success: true, data: await activeAnnouncementsFor(me(req)) })));
  router.post("/client-errors", errorLimiter, wrap(async (req, res) => {
    await recordClientError(me(req) || null, req.body);
    res.status(202).json({ success: true });
  }));

  const admin = Router();
  admin.use(requireRole("ADMIN"));
  admin.get("/health", wrap(async (_req, res) => res.json({ success: true, data: await systemHealth() })));

  admin.get("/announcements", wrap(async (_req, res) => {
    const rows = await Announcement.find().sort({ created_at: -1 }).limit(100).lean();
    res.json({ success: true, data: rows.map(announcementDto) });
  }));
  admin.post("/announcements", wrap(async (req, res) => {
    const doc = await Announcement.create({ ...normalizeAnnouncement(req.body ?? {}), created_by: me(req) || null });
    void audit(req, doc._id, `Đăng thông báo chung "${doc.title}"`);
    res.status(201).json({ success: true, data: announcementDto(doc.toObject()) });
  }));
  admin.patch("/announcements/:id", wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new SystemError(400, "Mã không hợp lệ");
    const patch = normalizeAnnouncement(req.body ?? {}, true);
    const cur: any = await Announcement.findById(req.params.id).lean();
    if (!cur) throw new SystemError(404, "Không tìm thấy thông báo");
    const starts = (patch.starts_at as Date) ?? cur.starts_at;
    const ends = patch.ends_at !== undefined ? (patch.ends_at as Date | null) : cur.ends_at;
    if (ends && starts && ends <= starts) throw new SystemError(400, "Thời điểm kết thúc phải sau thời điểm bắt đầu");
    const doc: any = await Announcement.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true }).lean();
    void audit(req, doc._id, `Sửa thông báo chung "${doc.title}"`, patch);
    res.json({ success: true, data: announcementDto(doc) });
  }));
  admin.delete("/announcements/:id", wrap(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new SystemError(400, "Mã không hợp lệ");
    const doc: any = await Announcement.findByIdAndDelete(req.params.id).lean();
    if (!doc) throw new SystemError(404, "Không tìm thấy thông báo");
    void audit(req, doc._id, `Xoá thông báo chung "${doc.title}"`);
    res.json({ success: true });
  }));

  admin.get("/client-errors", wrap(async (req, res) => res.json({ success: true, data: await listClientErrors(Number(req.query.limit) || 100) })));
  admin.delete("/client-errors/:id", wrap(async (req, res) => {
    if (req.params.id === "all") await ClientError.deleteMany({});
    else if (mongoose.isValidObjectId(req.params.id)) await ClientError.deleteOne({ _id: req.params.id });
    else throw new SystemError(400, "Mã không hợp lệ");
    res.json({ success: true });
  }));

  admin.get("/export/users.csv", wrap(async (req, res) => {
    const [users, plans, owned] = await Promise.all([
      User.find({ system_role: { $ne: "ADMIN" } }).select("name email status plan_id max_projects created_at").sort({ created_at: -1 }).lean(),
      AccountPlan.find().select("name").lean(),
      Project.aggregate([{ $match: { "status.is_trashed": { $ne: true } } }, { $group: { _id: "$owner_id", n: { $sum: 1 } } }]),
    ]);
    const planName = new Map(plans.map((p: any) => [String(p._id), p.name]));
    const ownedBy = new Map(owned.map((o: any) => [String(o._id), o.n]));
    const head = ["Họ tên", "Email", "Trạng thái", "Gói", "Số dự án tối đa", "Dự án đang sở hữu", "Ngày tạo"];
    const lines = users.map((u: any) => [
      u.name ?? "", u.email, u.status === "INACTIVE" ? "Đã khoá" : "Hoạt động", u.plan_id ? planName.get(String(u.plan_id)) ?? "" : "Tuỳ chỉnh",
      u.max_projects ?? "Không giới hạn", ownedBy.get(String(u._id)) ?? 0, u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : "",
    ].map(csvCell).join(","));
    void audit(req, me(req), `Xuất danh sách ${users.length} người dùng (CSV)`);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="nguoi-dung-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send("﻿" + [head.map(csvCell).join(","), ...lines].join("\r\n"));
  }));

  router.use("/admin", admin);
  return router;
}
