import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Lịch sử nội dung của từng use case / test case (bản chụp TRƯỚC mỗi lần sửa hoặc xoá), theo `lineage_id` nên xuyên
 * suốt các phiên bản (mỗi lần bump, use case/test case được clone sang `_id` mới nhưng giữ lineage). Ghi bởi
 * `internal/hooks/revisions.ts`; đọc qua `/api/history`. Mỗi mục giữ tối đa `MAX_REVISIONS` bản mới nhất.
 */
const entityRevisionSchema = new Schema(
  {
    project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true },
    entity: { type: String, enum: ["usecase", "testcase"], required: true },
    lineage_id: { type: String, required: true },
    item_id: { type: Schema.Types.ObjectId, required: true },
    version_id: { type: Schema.Types.ObjectId, ref: "versions", default: null },
    action: { type: String, enum: ["update", "delete"], required: true },
    label: { type: String, default: "" },
    snapshot: { type: Schema.Types.Mixed, required: true },
    hash: { type: String, required: true },
    by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false }, collection: "entity_revisions" },
);

entityRevisionSchema.index({ project_id: 1, entity: 1, lineage_id: 1, created_at: -1 });

export type EntityRevision = InferSchemaType<typeof entityRevisionSchema>;
const EntityRevisionModel = model("entity_revisions", entityRevisionSchema);
export default EntityRevisionModel;
