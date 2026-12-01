import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Nhóm tài nguyên AI (Admin quản lý): gom API key Claude thành nhóm và gán nhóm cho người dùng hoặc dự án. Cổng AI chọn
 * key theo thứ tự người dùng → dự án → nhóm mặc định. Quota (sprint 8) đặt theo người/tháng và theo nhóm/tháng.
 */
const aiResourceGroupSchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true },
  description: { type: String, default: "" },
  is_default: { type: Boolean, default: false },
  key_ids: [{ type: Schema.Types.ObjectId, ref: "api_keys" }],
  user_ids: [{ type: Schema.Types.ObjectId, ref: "users" }],
  project_ids: [{ type: Schema.Types.ObjectId, ref: "projects" }],
  // Model mặc định cho mọi lệnh gọi của nhóm (trống = AI_DEFAULT_MODEL)
  default_model: { type: String, default: null },
  // Quota mỗi người mỗi tháng (null = không giới hạn) và cả nhóm mỗi tháng
  quota: {
    user_tokens: { type: Number, default: null },
    user_cost_usd: { type: Number, default: null },
    user_runs: { type: Number, default: null },
    group_tokens: { type: Number, default: null },
    group_cost_usd: { type: Number, default: null },
    // vượt quota: chặn lệnh gọi mới hay chỉ cảnh báo
    on_exceed: { type: String, enum: ["block", "warn"], default: "block" },
  },
  // Số lượt chạy AI cùng lúc mỗi người (agent, sprint 11)
  max_concurrent_runs: { type: Number, default: 1 },
  created_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
}, { timestamps: true });

aiResourceGroupSchema.index({ user_ids: 1 });
aiResourceGroupSchema.index({ project_ids: 1 });

type AiResourceGroupType = InferSchemaType<typeof aiResourceGroupSchema>;
export default model<AiResourceGroupType>("ai_resource_groups", aiResourceGroupSchema);
