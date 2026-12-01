import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Cấu hình phát hành/deploy của một dự án (tách khỏi `projects` để không kích hoạt hook đồng bộ dự án).
 * `ingest_key`: khoá công khai (như DSN) để bản đã deploy gửi lỗi/CI báo trạng thái — chỉ ghi được lỗi/trạng thái của
 * đúng dự án này, đổi được bất cứ lúc nào.
 */
const deploySettingSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true, unique: true },
  ingest_key: { type: String, required: true, unique: true },
  workflow: { type: String, default: "forgeai-deploy.yml" },
  environments: { type: [String], default: ["preview", "staging", "production"] },
  app_url: { type: String, default: null },
  auto_bug: { type: Boolean, default: false }, // lỗi mới → tự tạo Bug
  updated_at: { type: Date, default: Date.now },
});

export default model<InferSchemaType<typeof deploySettingSchema>>("deploy_settings", deploySettingSchema);
