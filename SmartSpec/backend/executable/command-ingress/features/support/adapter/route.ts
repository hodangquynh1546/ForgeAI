import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { requireAuthorizedUser, requireRole } from "../../../middlewares/auth";
import LogModel from "../../../../../internal/model/log";
import SupportQuestion from "../../../../../internal/model/support_question";
import logger from "../../../../../lib/logger";
import {
  adminSummary, askBot, getMyThread, getThreadForAdmin, helpIndex, listThreads, markReadByAdmin, markReadByUser,
  recordQuestion, replyAsAdmin, sendFromUser, SupportError, unreadForUser, updateThread,
} from "../domain/service";

/**
 * /api/support — hỗ trợ người dùng.
 *   GET  /help                      bài hướng dẫn (trang Trợ giúp, bot)
 *   POST /bot                       hỏi bot hướng dẫn {question, page, history}
 *   POST /bot/handoff               ghi câu bot chưa trả lời được (ẩn danh) khi người dùng chuyển cho admin
 *   GET  /thread · POST /messages · POST /read · GET /unread     nhắn tin với admin
 *   /admin/...                      hộp thư của quản trị viên (ADMIN)
 */
const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
  fn(req, res).catch((e) => {
    if (e instanceof SupportError) return void res.status(e.status).json({ success: false, message: e.message });
    next(e);
  });
const me = (req: Request) => String((req as any).getSubject?.() ?? "");

// chống spam: theo người (sau xác thực), không theo IP
const perUser = (windowMs: number, limit: number, message: string) =>
  rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false, keyGenerator: (req) => me(req) || String(req.ip), message: { success: false, message } });
const sendLimiter = perUser(60_000, 15, "Bạn gửi quá nhanh, vui lòng chờ một chút.");
const botLimiter = perUser(60_000, 12, "Bạn hỏi quá nhanh, vui lòng chờ một chút.");

const audit = (req: Request, threadId: string, message: string, after?: unknown) =>
  LogModel.create({ user_id: me(req) || null, action: "support_update", target_id: threadId, target_type: "support", level: "info", details: { message, after } } as any)
    .catch((e: any) => logger.warn(`[support] không ghi được nhật ký: ${e?.message}`));

export default function initSupportRoute(): Router {
  const router = Router();
  router.use(requireAuthorizedUser);

  router.get("/help", (_req, res) => void res.json({ success: true, data: helpIndex() }));

  router.post("/bot", botLimiter, wrap(async (req, res) => {
    const { question, page, history } = req.body ?? {};
    const data = await askBot(me(req), question, { page: typeof page === "string" ? page.slice(0, 300) : null, history: Array.isArray(history) ? history : [] });
    res.json({ success: true, data });
  }));
  router.post("/bot/handoff", wrap(async (req, res) => {
    await recordQuestion(String(req.body?.question ?? ""), "handoff", typeof req.body?.page === "string" ? req.body.page : null);
    res.json({ success: true });
  }));

  router.get("/thread", wrap(async (req, res) => res.json({ success: true, data: await getMyThread(me(req)) })));
  router.get("/unread", wrap(async (req, res) => res.json({ success: true, data: { unread: await unreadForUser(me(req)) } })));
  router.post("/read", wrap(async (req, res) => res.json({ success: true, data: await markReadByUser(me(req)) })));
  router.post("/messages", sendLimiter, wrap(async (req, res) => {
    const data = await sendFromUser(me(req), req.body?.body, req.body?.context);
    res.status(201).json({ success: true, data });
  }));

  // ---------------------------------------------------------------- quản trị viên
  const admin = Router();
  admin.use(requireRole("ADMIN"));
  admin.get("/summary", wrap(async (_req, res) => res.json({ success: true, data: await adminSummary() })));
  admin.get("/threads", wrap(async (req, res) => {
    const q = req.query as Record<string, string>;
    res.json({ success: true, data: await listThreads({ status: q.status, search: q.q, unread: q.unread === "1" || q.unread === "true", limit: Number(q.limit) || 100 }) });
  }));
  admin.get("/threads/:id", wrap(async (req, res) => res.json({ success: true, data: await getThreadForAdmin(req.params.id) })));
  admin.post("/threads/:id/read", wrap(async (req, res) => res.json({ success: true, data: await markReadByAdmin(req.params.id) })));
  admin.post("/threads/:id/reply", sendLimiter, wrap(async (req, res) => {
    const note = req.body?.note === true;
    const data = await replyAsAdmin(req.params.id, me(req), req.body?.body, { note });
    res.status(201).json({ success: true, data });
  }));
  admin.patch("/threads/:id", wrap(async (req, res) => {
    const patch: { status?: string; assigneeId?: string | null } = {};
    if (req.body?.status !== undefined) patch.status = req.body.status;
    if (req.body?.assigneeId !== undefined) patch.assigneeId = req.body.assigneeId;
    const data = await updateThread(req.params.id, patch);
    const label = patch.status === "closed" ? "Đánh dấu đã giải quyết" : patch.status === "open" ? "Mở lại" : "Cập nhật";
    void audit(req, req.params.id, `${label} cuộc trò chuyện hỗ trợ với ${data.user?.name || data.user?.email || "người dùng"}`, patch);
    res.json({ success: true, data });
  }));
  admin.get("/questions", wrap(async (_req, res) => {
    const rows = await SupportQuestion.find({}).sort({ count: -1, last_at: -1 }).limit(200).lean();
    res.json({ success: true, data: rows.map((r: any) => ({ id: String(r._id), text: r.text, reason: r.reason, count: r.count, page: r.page, lastAt: r.last_at })) });
  }));
  admin.delete("/questions/:id", wrap(async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw new SupportError(400, "Mã không hợp lệ");
    await SupportQuestion.deleteOne({ _id: req.params.id });
    res.json({ success: true });
  }));
  router.use("/admin", admin);
  return router;
}
