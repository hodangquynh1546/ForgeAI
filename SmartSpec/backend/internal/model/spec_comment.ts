import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Bình luận trên một use case / test case. Gắn theo `lineage_id` (ổn định qua các phiên bản, vì mỗi phiên bản clone
 * use case/test case sang `_id` mới), nên bình luận đi theo mục qua bản nháp/bản chốt.
 */
const specCommentSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true },
  entity: { type: String, enum: ["usecase", "testcase"], required: true },
  lineage_id: { type: String, required: true },
  target_id: { type: Schema.Types.ObjectId, default: null }, // _id người viết đang xem (để mở lại từ thông báo)
  author_id: { type: Schema.Types.ObjectId, ref: "users", required: true },
  body: { type: String, required: true, maxlength: 2000 },
  mentions: { type: [Schema.Types.ObjectId], default: [] },
  created_at: { type: Date, default: Date.now },
  edited_at: { type: Date, default: null },
});
specCommentSchema.index({ project_id: 1, entity: 1, lineage_id: 1, created_at: 1 });

type SpecCommentType = InferSchemaType<typeof specCommentSchema>;
export default model<SpecCommentType>("spec_comments", specCommentSchema);
