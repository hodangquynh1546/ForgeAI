import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Bản phát hành (Cổng 5): gom các việc đã xong của một sprint ở module Công việc thành một phiên bản phần mềm kèm ghi chú
 * phát hành (sinh tự động, sửa được). Phát hành = chốt nội dung (+ tạo tag git nếu dự án đã liên kết kho GitHub).
 */
const itemSchema = new Schema({
  issue_id: { type: String, required: true },
  key: { type: String, default: null },
  title: { type: String, default: "" },
  type: { type: String, default: null },
  usecase_id: { type: String, default: null },
}, { _id: false });

const releaseSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true, index: true },
  version: { type: String, required: true }, // 1.4.0
  name: { type: String, default: "" },
  sprint: { type: new Schema({ id: String, name: String, start_date: String, end_date: String, status: String }, { _id: false }), default: null },
  spec_version: { type: String, default: null }, // phiên bản đặc tả tại lúc tạo
  status: { type: String, enum: ["DRAFT", "RELEASED"], default: "DRAFT", index: true },
  notes: { type: String, default: "" },
  items: { type: [itemSchema], default: [] },
  tag: { type: new Schema({ name: String, sha: String, url: String }, { _id: false }), default: null },
  created_by: { type: Schema.Types.ObjectId, ref: "users", required: true },
  released_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  released_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
});
releaseSchema.index({ project_id: 1, version: 1 }, { unique: true });

export default model<InferSchemaType<typeof releaseSchema>>("releases", releaseSchema);
