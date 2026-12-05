import mongoose from "mongoose";
import logger from "../../../../../lib/logger";
import SpecComment from "../../../../../internal/model/spec_comment";
import Project from "../../../../../internal/model/project";
import User from "../../../../../internal/model/user";
import Notification from "../../../../../internal/model/notification";
import mailService from "../../../services/sendMail.service";
import env from "../../../utils/env";
import { wantsEmail } from "../../../shared/emailPrefs";

/**
 * Bình luận + @nhắc tên trên use case / test case. Mọi thành viên đã chấp nhận (kể cả người xem) đọc và viết được;
 * xoá: người viết hoặc chủ dự án; sửa: chỉ người viết. Người được nhắc phải là thành viên dự án (giao diện gửi kèm
 * danh sách id chọn từ gợi ý, máy chủ lọc lại) và nhận thông báo MENTION + email nếu đang không online và chưa tắt.
 */
export const MAX_COMMENT = 2000;
export const ENTITIES = ["usecase", "testcase"] as const;
export type CommentEntity = (typeof ENTITIES)[number];

export class CommentError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Role = "owner" | "editor" | "viewer";
interface Member { id: string; role: Role }

async function membersOf(projectId: string): Promise<{ project: any; members: Member[] }> {
  if (!mongoose.isValidObjectId(projectId)) throw new CommentError(400, "Mã dự án không hợp lệ");
  const project: any = await Project.findById(projectId).select("name owner_id members status").lean();
  if (!project) throw new CommentError(404, "Không tìm thấy dự án");
  const members: Member[] = [{ id: String(project.owner_id), role: "owner" }];
  for (const m of project.members ?? []) {
    if (m.status === "accepted" && String(m.user_id) !== String(project.owner_id)) members.push({ id: String(m.user_id), role: (m.role as Role) ?? "viewer" });
  }
  return { project, members };
}

async function access(projectId: string, userId: string) {
  const { project, members } = await membersOf(projectId);
  const me = members.find((m) => m.id === String(userId));
  if (!me) throw new CommentError(403, "Bạn không phải thành viên dự án này");
  return { project, members, role: me.role };
}

function checkEntity(entity: string): CommentEntity {
  if (!(ENTITIES as readonly string[]).includes(entity)) throw new CommentError(400, "Loại mục không hợp lệ");
  return entity as CommentEntity;
}

function cleanBody(body: unknown): string {
  const text = String(body ?? "").replace(/\r\n/g, "\n").trim();
  if (!text) throw new CommentError(400, "Bình luận không được để trống");
  if (text.length > MAX_COMMENT) throw new CommentError(400, `Bình luận tối đa ${MAX_COMMENT} ký tự`);
  return text;
}

const emit = (room: string, event: string, payload: unknown) =>
  import("../../../socket").then(({ io }) => io?.to(room).emit(event, payload)).catch(() => undefined);

export function commentDto(c: any, userId?: string, role?: Role) {
  const author = c.author_id && typeof c.author_id === "object" && "_id" in c.author_id ? c.author_id : null;
  const authorId = author ? String(author._id) : String(c.author_id ?? "");
  return {
    id: String(c._id),
    body: c.body,
    at: c.created_at,
    editedAt: c.edited_at ?? null,
    author: author ? { id: authorId, name: author.name || author.email, avatar: author.avatar_url ?? null } : { id: authorId, name: "(tài khoản đã xoá)", avatar: null },
    mentions: (c.mentions ?? []).map(String),
    canEdit: !!userId && authorId === String(userId),
    canDelete: !!userId && (authorId === String(userId) || role === "owner"),
  };
}

export async function listComments(projectId: string, entity: string, lineageId: string, userId: string) {
  const kind = checkEntity(entity);
  const { role } = await access(projectId, userId);
  const rows = await SpecComment.find({ project_id: projectId, entity: kind, lineage_id: String(lineageId) })
    .sort({ created_at: 1 })
    .limit(300)
    .populate("author_id", "name email avatar_url")
    .lean();
  return rows.map((c) => commentDto(c, userId, role));
}

/** Số bình luận theo lineage của một loại mục trong dự án (huy hiệu ở danh sách). */
export async function commentCounts(projectId: string, entity: string, userId: string): Promise<Record<string, number>> {
  const kind = checkEntity(entity);
  await access(projectId, userId);
  const rows = await SpecComment.aggregate([
    { $match: { project_id: new mongoose.Types.ObjectId(projectId), entity: kind } },
    { $group: { _id: "$lineage_id", n: { $sum: 1 } } },
  ]);
  return Object.fromEntries(rows.map((r: any) => [r._id, r.n]));
}

/** Thành viên để gợi ý khi gõ @ (không kèm email của người khác ngoài tên hiển thị + email để phân biệt trùng tên). */
export async function mentionCandidates(projectId: string, userId: string) {
  const { members } = await access(projectId, userId);
  const users: any[] = await User.find({ _id: { $in: members.map((m) => m.id) } }).select("name email avatar_url").lean();
  return users.map((u) => ({ id: String(u._id), name: u.name || u.email, email: u.email, avatar: u.avatar_url ?? null, me: String(u._id) === String(userId) }));
}

export async function addComment(
  projectId: string,
  entity: string,
  lineageId: string,
  userId: string,
  input: { body?: unknown; mentions?: unknown; targetId?: unknown; targetName?: unknown },
) {
  const kind = checkEntity(entity);
  const { project, members, role } = await access(projectId, userId);
  const body = cleanBody(input.body);
  const lineage = String(lineageId ?? "").trim();
  if (!lineage || lineage.length > 64) throw new CommentError(400, "Mã mục không hợp lệ");
  const memberIds = new Set(members.map((m) => m.id));
  const mentions = Array.isArray(input.mentions)
    ? Array.from(new Set(input.mentions.map(String))).filter((id) => memberIds.has(id) && id !== String(userId)).slice(0, 20)
    : [];
  const targetId = mongoose.isValidObjectId(input.targetId) ? String(input.targetId) : null;
  const created = await SpecComment.create({ project_id: projectId, entity: kind, lineage_id: lineage, target_id: targetId, author_id: userId, body, mentions });
  const populated = await SpecComment.findById(created._id).populate("author_id", "name email avatar_url").lean();
  const dto = commentDto(populated, userId, role);
  void emit(`project_${projectId}`, "comment:changed", { entity: kind, lineageId: lineage, by: String(userId) });
  if (mentions.length) {
    const targetName = String(input.targetName ?? "").slice(0, 120);
    void notifyMentions({ project, kind, targetId, targetName, authorId: String(userId), mentions, body }).catch((e) =>
      logger.warn(`[comment] không gửi được thông báo nhắc tên: ${e?.message}`),
    );
  }
  return dto;
}

export async function editComment(commentId: string, userId: string, bodyIn: unknown) {
  if (!mongoose.isValidObjectId(commentId)) throw new CommentError(400, "Mã bình luận không hợp lệ");
  const c: any = await SpecComment.findById(commentId).lean();
  if (!c) throw new CommentError(404, "Không tìm thấy bình luận");
  const { role } = await access(String(c.project_id), userId);
  if (String(c.author_id) !== String(userId)) throw new CommentError(403, "Chỉ người viết được sửa bình luận");
  const body = cleanBody(bodyIn);
  const updated = await SpecComment.findByIdAndUpdate(commentId, { $set: { body, edited_at: new Date() } }, { new: true })
    .populate("author_id", "name email avatar_url")
    .lean();
  void emit(`project_${c.project_id}`, "comment:changed", { entity: c.entity, lineageId: c.lineage_id, by: String(userId) });
  return commentDto(updated, userId, role);
}

export async function deleteComment(commentId: string, userId: string) {
  if (!mongoose.isValidObjectId(commentId)) throw new CommentError(400, "Mã bình luận không hợp lệ");
  const c: any = await SpecComment.findById(commentId).lean();
  if (!c) throw new CommentError(404, "Không tìm thấy bình luận");
  const { role } = await access(String(c.project_id), userId);
  if (String(c.author_id) !== String(userId) && role !== "owner") throw new CommentError(403, "Chỉ người viết hoặc chủ dự án được xoá bình luận");
  await SpecComment.deleteOne({ _id: c._id });
  void emit(`project_${c.project_id}`, "comment:changed", { entity: c.entity, lineageId: c.lineage_id, by: String(userId) });
}

/** Xoá tài khoản: bỏ các bình luận của người đó (nhắc tên tới họ thì giữ nguyên câu chữ). */
export async function deleteCommentsByUser(userId: string) {
  await SpecComment.deleteMany({ author_id: userId });
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

async function isOnline(userId: string): Promise<boolean> {
  try {
    const { io } = await import("../../../socket");
    return !!io && (await io.in(`user_${userId}`).fetchSockets()).length > 0;
  } catch {
    return false;
  }
}

async function notifyMentions(a: { project: any; kind: CommentEntity; targetId: string | null; targetName: string; authorId: string; mentions: string[]; body: string }) {
  const author: any = await User.findById(a.authorId).select("name email").lean();
  const who = author?.name || author?.email || "Một thành viên";
  const what = a.kind === "usecase" ? "use case" : "test case";
  const where = a.targetName ? `${what} "${a.targetName}"` : what;
  const tab = a.kind === "usecase" ? "editor" : "testcases";
  const link = `/project/${a.project._id}/${tab}${a.targetId ? `?open=${a.targetId}` : ""}`;
  const message = `${who} nhắc đến bạn ở ${where} (${a.project.name}): ${a.body.slice(0, 140)}`;
  const base = env.CLIENT_URL || "http://localhost:5174";
  for (const id of a.mentions) {
    await Notification.create({ recipient_id: id, sender_id: a.authorId, type: "MENTION", title: "Bạn được nhắc đến", message, link });
    void emit(`user_${id}`, "notification", { type: "MENTION", title: "Bạn được nhắc đến", message });
    if (await isOnline(id)) continue;
    const user: any = await User.findById(id).select("email name setting").lean();
    if (!user?.email || !wantsEmail(user, "mentions")) continue;
    await mailService
      .sendEmail({
        emailTo: user.email,
        emailSubject: `ForgeAI: ${who} nhắc đến bạn`,
        emailText: `<p>Chào ${escapeHtml(user.name || "bạn")},</p><p><b>${escapeHtml(who)}</b> nhắc đến bạn ở ${escapeHtml(where)} trong dự án <b>${escapeHtml(a.project.name)}</b>:</p>`
          + `<blockquote style="border-left:3px solid #ccc;margin:0;padding:4px 12px;white-space:pre-wrap">${escapeHtml(a.body.slice(0, 1500))}</blockquote>`
          + `<p><a href="${base}${link}">Mở ForgeAI để xem</a></p>`
          + `<p style="font-size:12px;color:#777">Tắt email này ở trang Thông báo → Email từ Đặc tả.</p>`,
      } as any)
      .catch((e: any) => logger.warn(`[comment] gửi email nhắc tên lỗi: ${e?.message}`));
  }
}
