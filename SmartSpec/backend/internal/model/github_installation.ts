import { InferSchemaType, model, Schema } from "mongoose";

/** Một lần cài GitHub App của ForgeAI lên một tài khoản/tổ chức GitHub. */
const githubInstallationSchema = new Schema({
  installation_id: { type: Number, required: true, unique: true },
  account_login: { type: String, required: true },
  account_type: { type: String, default: null }, // User | Organization
  repository_selection: { type: String, default: null }, // all | selected
  installed_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  // dự án được phép chọn kho từ lần cài này (người cài đã xác minh quyền trên GitHub)
  project_ids: { type: [Schema.Types.ObjectId], default: [], index: true },
  suspended_at: { type: Date, default: null },
  deleted_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
});

export default model<InferSchemaType<typeof githubInstallationSchema>>("github_installations", githubInstallationSchema);

/** Webhook đã xử lý (X-GitHub-Delivery), để GitHub gửi lại không xử lý hai lần. Tự xoá sau 7 ngày. */
const githubDeliverySchema = new Schema({
  _id: { type: String },
  event: { type: String, required: true },
  received_at: { type: Date, default: Date.now, expires: 7 * 86400 },
});

export const GithubDelivery = model("github_deliveries", githubDeliverySchema);
