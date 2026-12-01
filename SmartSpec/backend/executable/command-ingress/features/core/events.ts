import CoreOutbox from "../../../../internal/model/core_outbox";
import Project from "../../../../internal/model/project";
import User from "../../../../internal/model/user";
import logger from "../../../../lib/logger";
import env from "../../utils/env";
import { rememberWorkLink } from "../work/domain/service";
import { callWork } from "./workClient";
import { onCoreChanged } from "../../../../internal/hooks/core-changed";

/**
 * Sự kiện một chiều Lõi → module Công việc: Lõi sở hữu người dùng, dự án, thành viên; Công việc chỉ nhận.
 *
 * - `enqueueUser/enqueueProject` (gọi từ hook của model) ghi một dòng chờ cho thực thể, gộp các thay đổi liên tiếp.
 * - `dispatchOnce` đọc trạng thái mới nhất, gửi lô tới `POST /api/integrations/core/events`, lưu `work_link` của dự án
 *   Công việc trả về, đánh dấu đã gửi; lỗi thì thử lại với backoff (tối đa ~1 giờ giữa hai lần).
 * - Bật bằng CORE_EVENTS_ENABLED (sau khi tắt ForgeBridge ở sprint 6, hoặc trên môi trường thử); tắt thì không ghi gì.
 */
export type CoreRole = "owner" | "editor" | "viewer";

export interface MemberState { coreId: string; email: string; name: string; role: CoreRole }
export interface UserState { coreId: string; email: string; name: string; locked: boolean }
export interface ProjectState {
  coreProjectId: string;
  workProjectId?: string;
  name: string;
  description: string;
  archived: boolean;
  owner: MemberState;
  members: MemberState[];
}

export function eventsEnabled(): boolean {
  return env.CORE_EVENTS_ENABLED && !!env.INTEGRATION_KEY;
}

async function enqueue(type: "user" | "project", entityId: unknown): Promise<void> {
  if (!eventsEnabled() || !entityId) return;
  try {
    await CoreOutbox.updateOne(
      { type, entity_id: String(entityId), pending: true },
      { $setOnInsert: { type, entity_id: String(entityId), pending: true, attempts: 0, created_at: new Date() }, $set: { next_at: new Date() } },
      { upsert: true },
    );
  } catch (e: any) {
    if (e?.code !== 11000) logger.warn(`[core-events] enqueue ${type} ${entityId}: ${e?.message}`); // 11000: dòng chờ đã có
  }
}

export const enqueueUser = (id: unknown) => enqueue("user", id);
export const enqueueProject = (id: unknown) => enqueue("project", id);

// mọi ghi qua Mongoose vào người dùng/dự án (internal/hooks/core-changed.ts) xếp hàng sự kiện
onCoreChanged((kind, id) => { void (kind === "user" ? enqueueUser(id) : enqueueProject(id)); });

const nameOf = (u: any) => String(u?.name || String(u?.email ?? "").split("@")[0]);

export async function userState(id: string): Promise<UserState | null> {
  const u: any = await User.findById(id).select("email name status").lean();
  if (!u) return null;
  return { coreId: String(u._id), email: String(u.email).toLowerCase(), name: nameOf(u), locked: u.status === "INACTIVE" };
}

/** Trạng thái dự án như Lõi thấy: chủ + thành viên đã chấp nhận; thùng rác = lưu trữ ở Công việc. */
export async function projectState(id: string): Promise<ProjectState | null> {
  const p: any = await Project.findById(id).select("name description owner_id members status work_link").lean();
  if (!p) return null;
  const ids = [String(p.owner_id), ...(p.members ?? []).filter((m: any) => m.status === "accepted").map((m: any) => String(m.user_id))];
  const users: any[] = await User.find({ _id: { $in: ids } }).select("email name").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const person = (uid: string, role: CoreRole): MemberState | null => {
    const u = byId.get(uid);
    return u ? { coreId: uid, email: String(u.email).toLowerCase(), name: nameOf(u), role } : null;
  };
  const owner = person(String(p.owner_id), "owner");
  if (!owner) return null;
  const members: MemberState[] = [];
  for (const m of p.members ?? []) {
    if (m.status !== "accepted" || String(m.user_id) === owner.coreId) continue;
    const s = person(String(m.user_id), m.role === "viewer" ? "viewer" : "editor");
    if (s) members.push(s);
  }
  return {
    coreProjectId: String(p._id),
    ...(p.work_link?.project_id ? { workProjectId: p.work_link.project_id } : {}),
    name: String(p.name ?? "").slice(0, 100) || "Dự án",
    description: String(p.description ?? ""),
    archived: !!p.status?.is_trashed,
    owner,
    members,
  };
}

export interface ApplyResult {
  users: number;
  projects: Array<{ coreProjectId: string; workProjectId: string; key: string; workspaceId: string; teamId: string; created: boolean }>;
  failures: Array<{ kind: string; id: string; code: string; message: string }>;
}

/** Gửi một lô trạng thái tới module Công việc và lưu liên kết dự án trả về. Dùng chung cho worker và script gộp dữ liệu. */
export async function sendStates(users: UserState[], projects: ProjectState[]): Promise<ApplyResult> {
  const r = await callWork("POST", "/api/integrations/core/events", { users, projects }, 60_000);
  if (!r.ok) throw new Error(r.skipped ? "INTEGRATION_KEY chưa đặt" : `Công việc trả ${r.status}`);
  const result = r.body as ApplyResult;
  for (const p of result.projects ?? []) {
    await rememberWorkLink(p.coreProjectId, { project_id: p.workProjectId, project_key: p.key, workspace_id: p.workspaceId, team_id: p.teamId });
  }
  return result;
}

const BATCH = 50;
const backoffMs = (attempts: number) => Math.min(3_600_000, 2_000 * 2 ** Math.min(attempts, 11));

/** Một vòng gửi: tối đa BATCH dòng đến hạn. Trả số dòng đã gửi thành công. */
export async function dispatchOnce(now = new Date()): Promise<number> {
  const rows: any[] = await CoreOutbox.find({ pending: true, next_at: { $lte: now } }).sort({ next_at: 1 }).limit(BATCH).lean();
  if (!rows.length) return 0;
  const users: UserState[] = [];
  const projects: ProjectState[] = [];
  const gone: any[] = [];
  for (const row of rows) {
    const state = row.type === "user" ? await userState(row.entity_id) : await projectState(row.entity_id);
    if (!state) gone.push(row._id); // đã xoá ở Lõi: không có gì để gửi
    else if (row.type === "user") users.push(state as UserState);
    else projects.push(state as ProjectState);
  }
  const done = async (ids: any[]) => {
    if (ids.length) await CoreOutbox.updateMany({ _id: { $in: ids } }, { $set: { pending: false, sent_at: new Date(), last_error: null } });
  };
  await done(gone);
  if (!users.length && !projects.length) return 0;
  let result: ApplyResult;
  try {
    result = await sendStates(users, projects);
  } catch (e: any) {
    for (const row of rows.filter((r) => !gone.includes(r._id))) {
      await CoreOutbox.updateOne({ _id: row._id }, { $inc: { attempts: 1 }, $set: { next_at: new Date(Date.now() + backoffMs(row.attempts + 1)), last_error: String(e?.message ?? e) } });
    }
    return 0;
  }
  const failed = new Map((result.failures ?? []).map((f) => [`${f.kind}:${f.id}`, `${f.code}: ${f.message}`]));
  const ok: any[] = [];
  for (const row of rows) {
    if (gone.includes(row._id)) continue;
    const error = failed.get(`${row.type}:${row.entity_id}`);
    if (!error) ok.push(row._id);
    else {
      logger.warn(`[core-events] ${row.type} ${row.entity_id} refused: ${error}`);
      await CoreOutbox.updateOne({ _id: row._id }, { $inc: { attempts: 1 }, $set: { next_at: new Date(Date.now() + backoffMs(row.attempts + 1)), last_error: error } });
    }
  }
  await done(ok);
  return ok.length;
}

let timer: NodeJS.Timeout | null = null;
let running = false;

/** Worker nền: mỗi 2 giây gửi các dòng đến hạn (một vòng tại một thời điểm). */
export function startCoreEvents(intervalMs = 2_000): void {
  if (timer || !eventsEnabled()) return;
  timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      while ((await dispatchOnce()) === BATCH) { /* còn nữa: gửi tiếp ngay */ }
    } catch (e) {
      logger.warn(`[core-events] dispatch failed: ${(e as Error).message}`);
    } finally {
      running = false;
    }
  }, intervalMs);
  timer.unref?.();
  logger.info("[core-events] Lõi → Công việc: bật");
}

/** Đồng bộ lại toàn bộ (sau khi gộp dữ liệu, hoặc khi Admin yêu cầu): xếp hàng mọi người dùng và dự án. */
export async function enqueueEverything(): Promise<{ users: number; projects: number }> {
  const users: any[] = await User.find({}).select("_id").lean();
  const projects: any[] = await Project.find({}).select("_id").lean();
  for (const u of users) await enqueueUser(u._id);
  for (const p of projects) await enqueueProject(p._id);
  return { users: users.length, projects: projects.length };
}
