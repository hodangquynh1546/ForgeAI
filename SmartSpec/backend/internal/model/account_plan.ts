import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Gói tài khoản (Admin quản lý ở Quản trị → Gói tài khoản): giá/tháng, số dự án tối đa, AI bật/tắt + trần theo
 * ngày/tuần/tháng. Gán gói cho tài khoản = chép các giá trị này vào `users` (max_projects, monthly_price) và
 * `user_ai_policies`; `users.plan_id` nhớ gói đang dùng (null = Tuỳ chỉnh). Sửa gói → cập nhật mọi tài khoản đang dùng gói.
 */
const periodLimit = new Schema(
  { calls: { type: Number, default: null }, tokens: { type: Number, default: null }, cost_usd: { type: Number, default: null }, runs: { type: Number, default: null } },
  { _id: false },
);

const accountPlanSchema = new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  description: { type: String, default: "" },
  monthly_price: { type: Number, default: 0 },
  max_projects: { type: Number, default: null },
  ai_enabled: { type: Boolean, default: true },
  limits: {
    day: { type: periodLimit, default: () => ({}) },
    week: { type: periodLimit, default: () => ({}) },
    month: { type: periodLimit, default: () => ({}) },
  },
  sort: { type: Number, default: 0 },
  updated_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
}, { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } });

export type AccountPlanType = InferSchemaType<typeof accountPlanSchema>;
export default model<AccountPlanType>("account_plans", accountPlanSchema);
