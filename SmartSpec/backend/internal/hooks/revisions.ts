import { createHash } from "crypto";
import { Schema } from "mongoose";
import logger from "../../lib/logger";

/**
 * Ghi lịch sử nội dung use case / test case: trước mỗi lần sửa/xoá MỘT mục (save, findOneAndUpdate, updateOne,
 * findOneAndDelete, deleteOne…) chụp lại nội dung cũ vào `entity_revisions`. Không bao giờ làm hỏng việc ghi.
 * - Bỏ qua các lần ghi chỉ chạm trường không phải nội dung (tiến độ WorkHub, bug, cờ xem lại, kết quả chạy test…).
 * - Bỏ qua thao tác nhiều mục (updateMany/deleteMany: xoá phiên bản, đổi hàng loạt) và bản chụp trùng bản ngay trước.
 * - Người sửa lấy từ ngữ cảnh request (`shared/requestContext`).
 * `stripMeta`/`contentHash` là hàm thuần (có test).
 */
export type RevisionEntity = "usecase" | "testcase";

const COMMON_META = ["_id", "__v", "id_internal", "project_id", "version_id", "lineage_id", "audit", "createdAt", "updatedAt", "created_at", "updated_at", "created_by", "updated_by", "review", "bug"];
export const META_FIELDS: Record<RevisionEntity, string[]> = {
  usecase: [...COMMON_META, "implementation"],
  testcase: [...COMMON_META, "status", "actual_result", "executed_by", "executed_at", "execution_history", "execution_logs", "insights"],
};
export const MAX_REVISIONS = 50;

/** Nội dung (bỏ mã, mốc thời gian, trạng thái chạy/tiến độ) — phần được lưu và được khôi phục. */
export function stripMeta(entity: RevisionEntity, doc: any): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc ?? {})) if (!META_FIELDS[entity].includes(k)) out[k] = v;
  return JSON.parse(JSON.stringify(out)); // ObjectId/Date → chuỗi, bỏ undefined
}

const stable = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(stable) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as any)[k])])) : v;
export const contentHash = (snapshot: unknown) => createHash("sha1").update(JSON.stringify(stable(snapshot))).digest("hex");

/** Lần ghi chỉ chạm trường meta (không đổi nội dung) thì không cần chụp. */
export function touchesContent(entity: RevisionEntity, update: any): boolean {
  if (!update || typeof update !== "object") return true;
  const keys = [...Object.keys(update).filter((k) => !k.startsWith("$")), ...Object.entries(update).filter(([k, v]) => k.startsWith("$") && v && typeof v === "object").flatMap(([, v]) => Object.keys(v as object))];
  if (!keys.length) return true;
  return keys.some((k) => !META_FIELDS[entity].includes(k.split(".")[0]));
}

let currentUser: () => string | null = () => null;
/** main.ts/app nạp ngữ cảnh request vào đây (tránh model phụ thuộc tầng ứng dụng). */
export const setRevisionUserResolver = (fn: () => string | null) => { currentUser = fn; };

async function record(entity: RevisionEntity, before: any, action: "update" | "delete") {
  if (!before?._id || !before.project_id) return;
  const { default: Revision } = await import("../model/entity_revision");
  const snapshot = stripMeta(entity, before);
  const hash = contentHash(snapshot);
  const lineage = String(before.lineage_id || before._id);
  const last: any = await Revision.findOne({ project_id: before.project_id, entity, lineage_id: lineage }).sort({ created_at: -1 }).select("hash action").lean();
  if (last && last.hash === hash && last.action === action) return;
  await Revision.create({
    project_id: before.project_id, entity, lineage_id: lineage, item_id: before._id, version_id: before.version_id ?? null, action,
    label: String(before.name ?? before.title ?? ""), snapshot, hash, by: currentUser(),
  });
  // giữ MAX_REVISIONS bản mới nhất cho mỗi mục
  const old = await Revision.find({ project_id: before.project_id, entity, lineage_id: lineage }).sort({ created_at: -1 }).skip(MAX_REVISIONS).select("_id").lean();
  if (old.length) await Revision.deleteMany({ _id: { $in: old.map((o: any) => o._id) } });
}
const safeRecord = (entity: RevisionEntity, before: any, action: "update" | "delete") =>
  record(entity, before, action).catch((e) => logger.warn(`[revisions] không ghi được lịch sử ${entity}: ${(e as Error).message}`));

const SINGLE_UPDATE = ["findOneAndUpdate", "findOneAndReplace", "updateOne"] as const;
const SINGLE_DELETE = ["findOneAndDelete", "deleteOne"] as const;

export function attachRevisionHooks(schema: Schema, entity: RevisionEntity) {
  schema.pre("save", async function (this: any) {
    try {
      if (this.isNew) return;
      const changed: string[] = this.modifiedPaths();
      if (!changed.some((p) => !META_FIELDS[entity].includes(p.split(".")[0]))) return;
      this._revBefore = await this.constructor.findById(this._id).lean();
    } catch { /* best effort */ }
  });
  schema.post("save", function (this: any) {
    if (this._revBefore) void safeRecord(entity, this._revBefore, "update");
    this._revBefore = undefined;
  });

  schema.pre(SINGLE_UPDATE as any, async function (this: any) {
    try {
      if (!touchesContent(entity, this.getUpdate?.())) return;
      this._revBefore = await this.model.findOne(this.getFilter?.() ?? {}).lean();
    } catch { /* best effort */ }
  });
  schema.post(SINGLE_UPDATE as any, function (this: any, res: any) {
    const matched = res && (res.matchedCount ?? res.n ?? 1);
    if (this._revBefore && matched) void safeRecord(entity, this._revBefore, "update");
  });

  // deleteOne là thao tác truy vấn (Model.deleteOne) — doc.deleteOne() là hook tài liệu, bắt riêng
  schema.pre(SINGLE_DELETE as any, async function (this: any) {
    try { this._revBefore = await this.model.findOne(this.getFilter?.() ?? {}).lean(); } catch { /* best effort */ }
  });
  schema.post(SINGLE_DELETE as any, function (this: any, res: any) {
    const deleted = res && (res.deletedCount ?? 1);
    if (this._revBefore && deleted) void safeRecord(entity, this._revBefore, "delete");
  });
  schema.pre("deleteOne", { document: true, query: false }, function (this: any) {
    void safeRecord(entity, this.toObject?.() ?? this, "delete");
  });
}
