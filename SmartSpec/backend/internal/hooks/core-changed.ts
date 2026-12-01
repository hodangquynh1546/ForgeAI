import { Schema } from "mongoose";

/**
 * Báo "người dùng / dự án của Lõi vừa đổi" cho sự kiện Lõi → module Công việc (features/core/events.ts đăng ký bộ nhận
 * lúc khởi động; model không import trực tiếp để tránh import vòng). Chỉ các trường Công việc cần mới tính: người dùng
 * (email, tên, trạng thái khoá), dự án (tên, mô tả, chủ, thành viên, thùng rác). Mọi đường ghi qua Mongoose đều đi qua
 * đây; ghi thẳng bằng driver thì phải tự gọi `coreChanged`.
 */
type Kind = "user" | "project";
let listener: (kind: Kind, id: unknown) => void = () => undefined;

export function onCoreChanged(fn: (kind: Kind, id: unknown) => void): void {
  listener = fn;
}

export function coreChanged(kind: Kind, id: unknown): void {
  if (!id) return;
  try { listener(kind, id); } catch { /* best effort: never fail the write */ }
}

const USER_FIELDS = /^(email|name|status)(\.|$)/;
const PROJECT_FIELDS = /^(name|description|members|owner_id|status)(\.|$)/;

function attach(schema: Schema, kind: Kind, fields: RegExp) {
  schema.pre("save", function (this: any) {
    this._coreRelevant = this.isNew || this.modifiedPaths().some((p: string) => fields.test(p));
  });
  schema.post("save", function (doc: any) { if (doc?._coreRelevant) coreChanged(kind, doc._id); });
  schema.post("insertMany", function (docs: any) { for (const d of Array.isArray(docs) ? docs : [docs]) coreChanged(kind, d?._id); });
  schema.pre(["findOneAndUpdate", "updateOne", "updateMany"] as any, async function (this: any) {
    try {
      const u = this.getUpdate?.() ?? {};
      const keys = [...Object.keys(u).filter((k) => !k.startsWith("$")), ...Object.values(u).filter((v) => v && typeof v === "object").flatMap((v: any) => Object.keys(v))];
      if (!keys.some((k) => fields.test(k))) return;
      this._coreIds = (await this.model.find(this.getFilter?.() ?? {}).select("_id").lean()).map((d: any) => d._id);
    } catch { /* best effort */ }
  });
  schema.post(["findOneAndUpdate", "updateOne", "updateMany"] as any, function (this: any) {
    for (const id of this._coreIds ?? []) coreChanged(kind, id);
  });
  // xoá: dispatcher không còn trạng thái để gửi (người dùng xoá ở Lõi được khoá bên Công việc qua revokeEverywhere)
}

export const attachCoreUserHooks = (schema: Schema) => attach(schema, "user", USER_FIELDS);
export const attachCoreProjectHooks = (schema: Schema) => attach(schema, "project", PROJECT_FIELDS);
