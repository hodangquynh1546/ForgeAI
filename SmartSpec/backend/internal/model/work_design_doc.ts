import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Tài liệu thiết kế Lõi đã đẩy sang tab Tài liệu của module Công việc (giai đoạn 2, thay bảng design_links của
 * ForgeBridge): khoá tài liệu (srs, ucd:<slug>…) → id tài liệu ở Công việc + băm nội dung đã gửi + task đã gắn.
 */
const workDesignDocSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true },
  key: { type: String, required: true },
  doc_id: { type: String, required: true },
  hash: { type: String, default: "" },
  archived: { type: Boolean, default: false },
  linked_issues: { type: [String], default: [] },
  updated_at: { type: Date, default: Date.now },
});
workDesignDocSchema.index({ project_id: 1, key: 1 }, { unique: true });

export default model<InferSchemaType<typeof workDesignDocSchema>>("work_design_docs", workDesignDocSchema);
