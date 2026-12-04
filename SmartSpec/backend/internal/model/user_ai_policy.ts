import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Chính sách AI của từng tài khoản (Admin đặt ở trang Quản trị → Người dùng). Tách khỏi `users` để không chạy hook đồng
 * bộ tài khoản. Không có bản ghi = không giới hạn riêng (vẫn chịu hạn mức của nhóm tài nguyên).
 *  - `ai_enabled = false`: chặn mọi lệnh gọi AI và lượt chạy AI của người này.
 *  - `project_scope = "list"`: chỉ được dùng AI trong `project_ids`.
 *  - `limits.<day|week|month>`: lệnh gọi, token (vào + ra), chi phí USD, số task giao cho AI (lượt chạy); null = không giới hạn.
 * Kỳ tính theo giờ Việt Nam; tuần bắt đầu thứ Hai.
 */
const periodLimit = new Schema(
  {
    calls: { type: Number, default: null },
    tokens: { type: Number, default: null },
    cost_usd: { type: Number, default: null },
    runs: { type: Number, default: null },
  },
  { _id: false },
);

const userAiPolicySchema = new Schema({
  user_id: { type: Schema.Types.ObjectId, ref: "users", required: true, unique: true },
  ai_enabled: { type: Boolean, default: true },
  project_scope: { type: String, enum: ["all", "list"], default: "all" },
  project_ids: [{ type: Schema.Types.ObjectId, ref: "projects" }],
  limits: {
    day: { type: periodLimit, default: () => ({}) },
    week: { type: periodLimit, default: () => ({}) },
    month: { type: periodLimit, default: () => ({}) },
  },
  note: { type: String, default: "" },
  updated_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
}, { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } });

type UserAiPolicyType = InferSchemaType<typeof userAiPolicySchema>;
export default model<UserAiPolicyType>("user_ai_policies", userAiPolicySchema);
