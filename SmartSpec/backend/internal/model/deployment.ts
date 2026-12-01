import { InferSchemaType, model, Schema } from "mongoose";

/** Một lần deploy thử/thật của dự án người dùng (GitHub Actions `forgeai-deploy.yml`, hoặc CI khác tự báo trạng thái). */
export const DEPLOY_STATUSES = ["QUEUED", "IN_PROGRESS", "SUCCESS", "FAILURE", "CANCELLED"] as const;

const deploymentSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true, index: true },
  release_id: { type: Schema.Types.ObjectId, ref: "releases", default: null },
  environment: { type: String, default: "preview" }, // preview | staging | production | …
  ref: { type: String, default: null }, // nhánh/tag
  sha: { type: String, default: null },
  status: { type: String, enum: DEPLOY_STATUSES, default: "QUEUED", index: true },
  source: { type: String, enum: ["github_actions", "api"], required: true },
  url: { type: String, default: null }, // địa chỉ bản đã deploy
  run_url: { type: String, default: null }, // trang lần chạy CI
  workflow_run_id: { type: Number, default: null },
  error: { type: String, default: null },
  requested_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  created_at: { type: Date, default: Date.now },
  started_at: { type: Date, default: null },
  finished_at: { type: Date, default: null },
});
deploymentSchema.index({ project_id: 1, created_at: -1 });

export default model<InferSchemaType<typeof deploymentSchema>>("deployments", deploymentSchema);
