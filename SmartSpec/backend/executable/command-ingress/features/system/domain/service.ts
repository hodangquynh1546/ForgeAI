import { createHash } from "crypto";
import mongoose from "mongoose";
import Announcement from "../../../../../internal/model/announcement";
import ClientError from "../../../../../internal/model/client_error";
import User from "../../../../../internal/model/user";

export class SystemError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    Object.setPrototypeOf(this, SystemError.prototype);
  }
}

// ---------------------------------------------------------------- thông báo toàn hệ thống

const LEVELS = ["info", "warning", "success"];
export function normalizeAnnouncement(body: any, partial = false) {
  const out: Record<string, unknown> = {};
  if (!partial || body.title !== undefined) {
    const title = String(body.title ?? "").trim();
    if (!title) throw new SystemError(400, "Thiếu tiêu đề");
    if (title.length > 160) throw new SystemError(400, "Tiêu đề tối đa 160 ký tự");
    out.title = title;
  }
  if (!partial || body.body !== undefined) {
    const text = String(body.body ?? "").trim();
    if (text.length > 1000) throw new SystemError(400, "Nội dung tối đa 1000 ký tự");
    out.body = text;
  }
  if (!partial || body.level !== undefined) {
    const level = body.level ?? "info";
    if (!LEVELS.includes(level)) throw new SystemError(400, "Mức thông báo không hợp lệ");
    out.level = level;
  }
  if (!partial || body.planIds !== undefined) {
    const ids = Array.isArray(body.planIds) ? body.planIds.map(String) : [];
    if (ids.some((id: string) => !mongoose.isValidObjectId(id))) throw new SystemError(400, "Gói không hợp lệ");
    out.plan_ids = ids;
  }
  const date = (v: unknown, name: string) => {
    if (v === null || v === "" || v === undefined) return null;
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime())) throw new SystemError(400, `${name} không hợp lệ`);
    return d;
  };
  if (!partial || body.startsAt !== undefined) out.starts_at = date(body.startsAt, "Thời điểm bắt đầu") ?? new Date();
  if (!partial || body.endsAt !== undefined) out.ends_at = date(body.endsAt, "Thời điểm kết thúc");
  if (out.starts_at && out.ends_at && (out.ends_at as Date) <= (out.starts_at as Date)) throw new SystemError(400, "Thời điểm kết thúc phải sau thời điểm bắt đầu");
  if (body.active !== undefined) out.active = !!body.active;
  return out;
}

export const announcementDto = (a: any) => ({
  id: String(a._id), title: a.title, body: a.body, level: a.level, planIds: (a.plan_ids ?? []).map(String),
  startsAt: a.starts_at, endsAt: a.ends_at, active: a.active, createdAt: a.created_at,
});

/** Thông báo đang hiệu lực với người dùng này (theo gói). */
export async function activeAnnouncementsFor(userId: string, now = new Date()) {
  const user: any = await User.findById(userId).select("plan_id").lean();
  const plan = user?.plan_id ?? null;
  const rows = await Announcement.find({
    active: true,
    starts_at: { $lte: now },
    $and: [
      { $or: [{ ends_at: null }, { ends_at: { $gt: now } }] },
      { $or: [{ plan_ids: { $size: 0 } }, ...(plan ? [{ plan_ids: plan }] : [])] },
    ],
  }).sort({ starts_at: -1 }).limit(5).lean();
  return rows.map(announcementDto);
}

// ---------------------------------------------------------------- lỗi giao diện

const MAX_GROUPS = 500;
const cut = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export function errorKey(message: string, stack: string) {
  // vị trí đầu tiên trong stack, bỏ số dòng/cột và mã băm của tệp build để gộp qua các bản build
  const frame = (stack.split("\n").find((l) => /\.(vue|js|ts)/.test(l)) ?? "").replace(/[?#].*?(?=:\d)|:\d+:\d+|-[A-Za-z0-9_]{8}\.js/g, "").trim();
  return createHash("sha1").update(`${message.replace(/\d+/g, "N")}|${frame}`).digest("hex");
}

export async function recordClientError(userId: string | null, body: any) {
  const message = cut(body?.message, 500).trim();
  if (!message) throw new SystemError(400, "Thiếu thông điệp lỗi");
  const stack = cut(body?.stack, 4000);
  const source = ["error", "promise", "vue"].includes(body?.source) ? body.source : "error";
  const key = errorKey(message, stack);
  const page = cut(body?.page, 300) || null;
  const now = new Date();
  const update: any = {
    $set: { message, stack, source, page, agent: cut(body?.agent, 200) || null, last_at: now },
    $inc: { count: 1 },
    $setOnInsert: { key, first_at: now },
  };
  if (userId && mongoose.isValidObjectId(userId)) update.$push = { users: { $each: [userId], $slice: -20 } };
  await ClientError.updateOne({ key }, update, { upsert: true });
  // giữ tối đa MAX_GROUPS nhóm
  const extra = await ClientError.countDocuments() - MAX_GROUPS;
  if (extra > 0) {
    const old = await ClientError.find().sort({ last_at: 1 }).limit(extra).select("_id").lean();
    await ClientError.deleteMany({ _id: { $in: old.map((o: any) => o._id) } });
  }
}

export async function listClientErrors(limit = 100) {
  const rows = await ClientError.find().sort({ last_at: -1 }).limit(Math.min(limit, 500)).lean();
  return rows.map((r: any) => ({
    id: String(r._id), message: r.message, stack: r.stack, source: r.source, page: r.page, agent: r.agent, count: r.count,
    users: new Set((r.users ?? []).map(String)).size, lastAt: r.last_at, firstAt: r.first_at,
  }));
}
