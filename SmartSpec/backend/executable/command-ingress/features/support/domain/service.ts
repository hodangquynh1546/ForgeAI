import mongoose from "mongoose";
import logger from "../../../../../lib/logger";
import SupportThread from "../../../../../internal/model/support_thread";
import SupportMessage from "../../../../../internal/model/support_message";
import SupportQuestion from "../../../../../internal/model/support_question";
import User from "../../../../../internal/model/user";
import Notification from "../../../../../internal/model/notification";
import mailService from "../../../services/sendMail.service";
import env from "../../../utils/env";
import { wantsEmail } from "../../../shared/emailPrefs";
import { AiGatewayError, complete } from "../../ai_gateway/domain/gateway";
import { HELP_ARTICLES } from "./helpArticles";
import { articleText, fold, searchHelp } from "./helpSearch";

/**
 * Hỗ trợ người dùng: (1) bot hướng dẫn sử dụng, (2) nhắn tin với quản trị viên.
 * Realtime qua socket: người dùng ở phòng `user_<id>`, mọi admin ở phòng `admins` (socket.ts).
 */
export const MAX_BODY = 4000;
export const BOT_DAILY_LIMIT = Number(process.env.SUPPORT_BOT_DAILY_LIMIT ?? 30);
export const BOT_MODEL = process.env.SUPPORT_BOT_MODEL || "claude-haiku-5-5";

export class SupportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    Object.setPrototypeOf(this, SupportError.prototype);
  }
}

const emit = (room: string, event: string, payload: unknown) =>
  import("../../../socket").then(({ io }) => io?.to(room).emit(event, payload)).catch(() => undefined);

export interface MessageContext { page?: string | null; project_id?: string | null; agent?: string | null }

const cleanBody = (body: unknown) => {
  const text = String(body ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) throw new SupportError(400, "Nội dung tin nhắn trống");
  if (text.length > MAX_BODY) throw new SupportError(400, `Tin nhắn dài quá ${MAX_BODY} ký tự`);
  return text;
};
const cleanContext = (c: any): MessageContext | null => {
  if (!c || typeof c !== "object") return null;
  const cut = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
  const ctx = { page: cut(c.page, 300), project_id: cut(c.project_id, 40), agent: cut(c.agent, 200) };
  return ctx.page || ctx.project_id || ctx.agent ? ctx : null;
};
const preview = (s: string) => s.replace(/\s+/g, " ").slice(0, 140);

export const messageDto = (m: any) => ({
  id: String(m._id), from: m.from, body: m.body, at: m.created_at, context: m.context ?? null,
  author: m.author_id && typeof m.author_id === "object" && "name" in m.author_id ? { id: String(m.author_id._id), name: m.author_id.name || m.author_id.email } : null,
});

// ---------------------------------------------------------------- phía người dùng

export async function getMyThread(userId: string, limit = 100) {
  const thread: any = await SupportThread.findOne({ user_id: userId }).lean();
  if (!thread) return { thread: null, messages: [] };
  const rows = await SupportMessage.find({ thread_id: thread._id, from: { $ne: "note" } })
    .sort({ created_at: -1 }).limit(limit).populate("author_id", "name email").lean();
  return { thread: threadDto(thread), messages: rows.reverse().map(messageDto) };
}

export async function markReadByUser(userId: string) {
  const t: any = await SupportThread.findOneAndUpdate({ user_id: userId }, { $set: { unread_user: 0, user_seen_at: new Date() } }, { new: true }).lean();
  if (t) void emit("admins", "support:seen", { threadId: String(t._id), by: "user", at: t.user_seen_at });
  return { unread: 0 };
}

export async function unreadForUser(userId: string) {
  const t: any = await SupportThread.findOne({ user_id: userId }).select("unread_user").lean();
  return t?.unread_user ?? 0;
}

export async function sendFromUser(userId: string, body: unknown, context?: unknown) {
  const text = cleanBody(body);
  const now = new Date();
  const thread: any = await SupportThread.findOneAndUpdate(
    { user_id: userId },
    {
      $set: { status: "open", last_message_at: now, last_preview: preview(text), last_from: "user", user_seen_at: now },
      $inc: { unread_admin: 1 },
      $setOnInsert: { user_id: userId },
    },
    { upsert: true, new: true },
  ).lean();
  const msg = await SupportMessage.create({ thread_id: thread._id, from: "user", author_id: userId, body: text, context: cleanContext(context) });
  const dto = messageDto(msg.toObject());
  void emit("admins", "support:message", { threadId: String(thread._id), userId, message: dto, thread: threadDto(thread) });
  void emit(`user_${userId}`, "support:message", { message: dto }); // các tab khác của chính người gửi
  return { thread: threadDto(thread), message: dto };
}

// ---------------------------------------------------------------- phía quản trị

export const threadDto = (t: any) => ({
  id: String(t._id), userId: String(t.user_id?._id ?? t.user_id), status: t.status, lastAt: t.last_message_at, preview: t.last_preview,
  lastFrom: t.last_from, unreadUser: t.unread_user, unreadAdmin: t.unread_admin, assigneeId: t.assignee_id ? String(t.assignee_id) : null,
  userSeenAt: t.user_seen_at, adminSeenAt: t.admin_seen_at,
  user: t.user_id && typeof t.user_id === "object" && "email" in t.user_id
    ? { id: String(t.user_id._id), name: t.user_id.name, email: t.user_id.email, avatar: t.user_id.avatar_url ?? null, status: t.user_id.status }
    : undefined,
});

export async function listThreads(q: { status?: string; search?: string; unread?: boolean; limit?: number }) {
  const filter: any = {};
  if (q.status && ["open", "pending", "closed"].includes(q.status)) filter.status = q.status;
  else if (q.status === "active") filter.status = { $ne: "closed" };
  if (q.unread) filter.unread_admin = { $gt: 0 };
  if (q.search?.trim()) {
    const rx = new RegExp(q.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const users = await User.find({ $or: [{ name: rx }, { email: rx }] }).select("_id").limit(200).lean();
    filter.$or = [{ user_id: { $in: users.map((u: any) => u._id) } }, { last_preview: rx }];
  }
  const rows = await SupportThread.find(filter).sort({ last_message_at: -1 }).limit(Math.min(q.limit ?? 100, 200))
    .populate("user_id", "name email avatar_url status").lean();
  const counts = await SupportThread.aggregate([{ $group: { _id: "$status", n: { $sum: 1 }, unread: { $sum: { $cond: [{ $gt: ["$unread_admin", 0] }, 1, 0] } } } }]);
  const summary = { open: 0, pending: 0, closed: 0, unreadThreads: 0 } as Record<string, number>;
  for (const c of counts) { summary[c._id] = c.n; summary.unreadThreads += c.unread; }
  return { threads: rows.map(threadDto), summary };
}

export async function adminSummary() {
  const unreadThreads = await SupportThread.countDocuments({ unread_admin: { $gt: 0 } });
  return { unreadThreads };
}

export async function getThreadForAdmin(threadId: string, limit = 200) {
  if (!mongoose.isValidObjectId(threadId)) throw new SupportError(400, "Mã cuộc trò chuyện không hợp lệ");
  const thread: any = await SupportThread.findById(threadId).populate("user_id", "name email avatar_url status created_at plan_id max_projects").lean();
  if (!thread) throw new SupportError(404, "Không tìm thấy cuộc trò chuyện");
  const rows = await SupportMessage.find({ thread_id: thread._id }).sort({ created_at: -1 }).limit(limit).populate("author_id", "name email").lean();
  return { thread: threadDto(thread), user: thread.user_id, messages: rows.reverse().map(messageDto) };
}

export async function markReadByAdmin(threadId: string) {
  const t: any = await SupportThread.findByIdAndUpdate(threadId, { $set: { unread_admin: 0, admin_seen_at: new Date() } }, { new: true }).lean();
  if (!t) throw new SupportError(404, "Không tìm thấy cuộc trò chuyện");
  void emit(`user_${t.user_id}`, "support:seen", { by: "admin", at: t.admin_seen_at });
  void emit("admins", "support:thread", { thread: threadDto(t) });
  return threadDto(t);
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Người dùng có đang mở web không (còn socket trong phòng cá nhân). */
async function isOnline(userId: string): Promise<boolean> {
  try {
    const { io } = await import("../../../socket");
    return !!io && (await io.in(`user_${userId}`).fetchSockets()).length > 0;
  } catch {
    return false;
  }
}

export async function replyAsAdmin(threadId: string, adminId: string, body: unknown, opts: { note?: boolean } = {}) {
  if (!mongoose.isValidObjectId(threadId)) throw new SupportError(400, "Mã cuộc trò chuyện không hợp lệ");
  const text = cleanBody(body);
  const existing: any = await SupportThread.findById(threadId).lean();
  if (!existing) throw new SupportError(404, "Không tìm thấy cuộc trò chuyện");
  const msg = await SupportMessage.create({ thread_id: existing._id, from: opts.note ? "note" : "admin", author_id: adminId, body: text });
  const populated = await SupportMessage.findById(msg._id).populate("author_id", "name email").lean();
  const dto = messageDto(populated);
  if (opts.note) {
    void emit("admins", "support:message", { threadId, userId: String(existing.user_id), message: dto });
    return { thread: threadDto(existing), message: dto };
  }
  const now = new Date();
  const thread: any = await SupportThread.findByIdAndUpdate(
    threadId,
    {
      $set: { status: "pending", last_message_at: now, last_preview: preview(text), last_from: "admin", unread_admin: 0, admin_seen_at: now, assignee_id: existing.assignee_id ?? adminId },
      $inc: { unread_user: 1 },
    },
    { new: true },
  ).lean();
  const userId = String(existing.user_id);
  void emit(`user_${userId}`, "support:message", { message: dto, unread: thread.unread_user });
  void emit("admins", "support:message", { threadId, userId, message: dto, thread: threadDto(thread) });
  void notifyUser(userId, adminId, text).catch((e) => logger.warn(`[support] không gửi được thông báo: ${e?.message}`));
  return { thread: threadDto(thread), message: dto };
}

async function notifyUser(userId: string, adminId: string, text: string) {
  const title = "Quản trị viên đã trả lời";
  await Notification.create({ recipient_id: userId, sender_id: adminId, type: "SUPPORT", title, message: preview(text), link: "?support=admin" });
  // giao diện hiện toast bằng title/message của sự kiện (thiếu thì ra "undefined")
  void emit(`user_${userId}`, "notification", { type: "SUPPORT", title, message: preview(text) });
  if (await isOnline(userId)) return;
  const user: any = await User.findById(userId).select("email name setting").lean();
  if (!user?.email || !wantsEmail(user, "support")) return;
  const base = env.CLIENT_URL || "http://localhost:5174";
  await mailService.sendEmail({
    emailTo: user.email,
    emailSubject: "ForgeAI: quản trị viên đã trả lời bạn",
    emailText: `<p>Chào ${escapeHtml(user.name || "bạn")},</p><p>Quản trị viên vừa trả lời tin nhắn hỗ trợ của bạn:</p>`
      + `<blockquote style="border-left:3px solid #ccc;margin:0;padding:4px 12px;white-space:pre-wrap">${escapeHtml(text.slice(0, 1500))}</blockquote>`
      + `<p><a href="${base}/dashboard?support=admin">Mở ForgeAI để xem và trả lời</a></p>`,
  } as any);
}

export async function updateThread(threadId: string, patch: { status?: string; assigneeId?: string | null }) {
  if (!mongoose.isValidObjectId(threadId)) throw new SupportError(400, "Mã cuộc trò chuyện không hợp lệ");
  const $set: any = {};
  if (patch.status !== undefined) {
    if (!["open", "pending", "closed"].includes(String(patch.status))) throw new SupportError(400, "Trạng thái không hợp lệ");
    $set.status = patch.status;
  }
  if (patch.assigneeId !== undefined) {
    if (patch.assigneeId !== null && !mongoose.isValidObjectId(patch.assigneeId)) throw new SupportError(400, "Người phụ trách không hợp lệ");
    $set.assignee_id = patch.assigneeId;
  }
  if (!Object.keys($set).length) throw new SupportError(400, "Không có gì để cập nhật");
  const t: any = await SupportThread.findByIdAndUpdate(threadId, { $set }, { new: true }).populate("user_id", "name email avatar_url status").lean();
  if (!t) throw new SupportError(404, "Không tìm thấy cuộc trò chuyện");
  if ($set.status === "closed") {
    await SupportMessage.create({ thread_id: t._id, from: "system", body: "Cuộc trò chuyện đã được đánh dấu là đã giải quyết. Bạn vẫn có thể nhắn tiếp nếu cần." });
    void emit(`user_${t.user_id._id}`, "support:message", { message: { from: "system", body: "Cuộc trò chuyện đã được đánh dấu là đã giải quyết.", at: new Date() } });
  }
  void emit("admins", "support:thread", { thread: threadDto(t) });
  return threadDto(t);
}

/** Xoá tài khoản thì xoá luôn hộp thư hỗ trợ của người đó. */
export async function deleteSupportData(userId: string) {
  const t: any = await SupportThread.findOne({ user_id: userId }).select("_id").lean();
  if (!t) return;
  await SupportMessage.deleteMany({ thread_id: t._id });
  await SupportThread.deleteOne({ _id: t._id });
}

// ---------------------------------------------------------------- bot hướng dẫn

const usage = new Map<string, { day: string; n: number }>();
const today = () => new Date().toISOString().slice(0, 10);
export function takeBotQuota(userId: string): { ok: boolean; left: number } {
  const d = today();
  const u = usage.get(userId);
  const cur = u && u.day === d ? u : { day: d, n: 0 };
  if (cur.n >= BOT_DAILY_LIMIT) return { ok: false, left: 0 };
  cur.n += 1;
  usage.set(userId, cur);
  return { ok: true, left: BOT_DAILY_LIMIT - cur.n };
}
export const resetBotQuota = () => usage.clear(); // test

export async function recordQuestion(text: string, reason: "no_match" | "out_of_scope" | "handoff", page?: string | null) {
  const clean = String(text ?? "").trim().slice(0, 500);
  if (clean.length < 4) return;
  const key = fold(clean).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!key) return;
  await SupportQuestion.updateOne(
    { key },
    { $set: { text: clean, reason, page: page ? String(page).slice(0, 300) : null, last_at: new Date() }, $inc: { count: 1 } },
    { upsert: true },
  ).catch((e) => logger.warn(`[support] không ghi được câu hỏi: ${e?.message}`));
}

const NO_ANSWER = "[[NGOAI_PHAM_VI]]";
const BOT_SYSTEM = `Bạn là trợ lý hướng dẫn sử dụng của ứng dụng web ForgeAI (đặc tả yêu cầu, use case, test case, CSDL, UML, quản lý công việc).
Quy tắc:
- CHỈ trả lời câu hỏi về cách dùng ForgeAI, dựa trên "Tài liệu hướng dẫn" được cung cấp. Không bịa tính năng, nút hay đường dẫn không có trong tài liệu.
- Không đọc được dữ liệu dự án của người dùng; không viết đặc tả, code hay làm hộ công việc. Việc đó thì gợi ý dùng tab "Trợ lý AI" trong dự án.
- Nếu câu hỏi ngoài phạm vi hoặc tài liệu không có câu trả lời, chỉ trả lời đúng một dòng: ${NO_ANSWER}
- Trả lời ngắn gọn bằng ngôn ngữ người dùng hỏi (mặc định tiếng Việt), dạng các bước đánh số hoặc gạch đầu dòng, tối đa khoảng 120 từ. Có thể dùng **in đậm** cho tên nút.
- Không nhắc tới "tài liệu được cung cấp"; nói như người hướng dẫn.`;

export interface BotTurn { role: "user" | "assistant"; text: string }
export interface BotAnswer { answer: string; sources: Array<{ id: string; title: string; tab?: string; to?: string }>; mode: "ai" | "search" | "none"; handoff: boolean; left: number }

const sourceDto = (a: any) => ({ id: a.id, title: a.title, tab: a.tab, to: a.to });

export async function askBot(userId: string, question: unknown, opts: { page?: string | null; history?: BotTurn[] } = {}): Promise<BotAnswer> {
  const q = String(question ?? "").trim();
  if (!q) throw new SupportError(400, "Câu hỏi trống");
  if (q.length > 1000) throw new SupportError(400, "Câu hỏi dài quá 1000 ký tự");
  const quota = takeBotQuota(userId);
  if (!quota.ok) throw new SupportError(429, `Bạn đã hỏi trợ lý ${BOT_DAILY_LIMIT} lần hôm nay. Hãy xem trang Trợ giúp hoặc nhắn admin.`);

  // lấy thêm ngữ cảnh từ câu hỏi trước (câu hỏi nối tiếp kiểu "còn xoá thì sao?")
  const prevUser = (opts.history ?? []).filter((h) => h.role === "user").slice(-1)[0]?.text ?? "";
  let hits = searchHelp(q, 3);
  if (!hits.length && prevUser) hits = searchHelp(`${prevUser} ${q}`, 3);
  const sources = hits.map((h) => sourceDto(h.article));

  const history = (opts.history ?? []).slice(-6).filter((h) => h && (h.role === "user" || h.role === "assistant") && typeof h.text === "string")
    .map((h) => ({ role: h.role, content: h.text.slice(0, 1500) }));
  const docs = (hits.length ? hits.map((h) => h.article) : HELP_ARTICLES.filter((a) => ["support", "shortcuts"].includes(a.id))).map(articleText).join("\n\n");
  const toc = HELP_ARTICLES.map((a) => `- ${a.title}`).join("\n");
  try {
    const r = await complete({
      feature: "support_bot",
      exemptUser: true,
      model: BOT_MODEL,
      maxTokens: 700,
      system: BOT_SYSTEM,
      messages: [
        ...history,
        { role: "user", content: `Trang người dùng đang mở: ${opts.page || "không rõ"}\n\nTài liệu hướng dẫn liên quan:\n${docs}\n\nMục lục mọi hướng dẫn:\n${toc}\n\nCâu hỏi: ${q}` },
      ] as any,
    });
    const text = r.text.trim();
    if (!text || text.includes(NO_ANSWER)) {
      void recordQuestion(q, hits.length ? "out_of_scope" : "no_match", opts.page);
      return {
        answer: "Mình chỉ hướng dẫn cách sử dụng ForgeAI và chưa tìm thấy hướng dẫn cho câu này. Bạn có thể hỏi cách khác, xem trang Trợ giúp, hoặc chuyển câu hỏi cho quản trị viên.",
        sources, mode: "ai", handoff: true, left: quota.left,
      };
    }
    return { answer: text, sources, mode: "ai", handoff: false, left: quota.left };
  } catch (e) {
    // AI tắt / chưa có key / lỗi nhà cung cấp: vẫn trả các bài hướng dẫn khớp nhất
    if (!(e instanceof AiGatewayError)) logger.warn(`[support] bot: ${(e as Error)?.message}`);
    if (!hits.length) {
      void recordQuestion(q, "no_match", opts.page);
      return { answer: "Chưa tìm thấy hướng dẫn phù hợp. Hãy thử từ khoá khác (ví dụ: \"tạo dự án\", \"mời thành viên\", \"xuất SQL\") hoặc chuyển câu hỏi cho quản trị viên.", sources: [], mode: "none", handoff: true, left: quota.left };
    }
    const top = hits[0].article;
    return { answer: `**${top.title}**\n${top.body}`, sources, mode: "search", handoff: false, left: quota.left };
  }
}

export function helpIndex() {
  return HELP_ARTICLES.map((a) => ({ id: a.id, group: a.group, title: a.title, body: a.body, keywords: a.keywords, tab: a.tab ?? null, to: a.to ?? null }));
}
