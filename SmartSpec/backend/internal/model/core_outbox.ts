import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Outbox sự kiện Lõi → module Công việc. Mỗi dòng chỉ nói "thực thể này đã đổi"; lúc gửi, dispatcher đọc trạng thái
 * MỚI NHẤT của thực thể (state transfer), nên nhiều thay đổi liên tiếp gộp thành một dòng chờ và không bao giờ gửi dữ
 * liệu cũ. Một dòng chờ cho mỗi (type, entity_id): index unique một phần trên dòng chưa gửi.
 */
const coreOutboxSchema = new Schema({
  type: { type: String, enum: ["user", "project"], required: true },
  entity_id: { type: String, required: true },
  pending: { type: Boolean, default: true },
  attempts: { type: Number, default: 0 },
  next_at: { type: Date, default: Date.now },
  last_error: { type: String, default: null },
  created_at: { type: Date, default: Date.now },
  sent_at: { type: Date, default: null },
});

coreOutboxSchema.index({ type: 1, entity_id: 1 }, { unique: true, partialFilterExpression: { pending: true } });
coreOutboxSchema.index({ pending: 1, next_at: 1 });
// dòng đã gửi chỉ để tra cứu gần đây
coreOutboxSchema.index({ sent_at: 1 }, { expireAfterSeconds: 7 * 24 * 3600, partialFilterExpression: { pending: false } });

type CoreOutboxType = InferSchemaType<typeof coreOutboxSchema>;
export default model<CoreOutboxType>("core_outbox", coreOutboxSchema);
