import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Cài đặt doanh thu (một bản ghi, `key = "default"`): đơn vị tiền, giá thuê bao/tháng mặc định cho mỗi tài khoản đang hoạt
 * động, tỷ giá USD (chi phí AI tính bằng USD), và tháng bắt đầu tính (các tháng trước đó không có doanh thu).
 */
const billingSettingSchema = new Schema({
  key: { type: String, default: "default", unique: true },
  currency: { type: String, default: "VND" },
  default_price: { type: Number, default: 0 },
  usd_rate: { type: Number, default: 25000 },
  started_month: { type: String, default: null }, // "YYYY-MM"
  // bảng tính giá tài khoản Tuỳ chỉnh: phí nền + giá mỗi dự án + trần chi phí AI/tháng (USD) × tỷ giá × hệ số
  base_fee: { type: Number, default: 49000 },
  price_per_project: { type: Number, default: 20000 },
  unlimited_projects_price: { type: Number, default: 400000 },
  ai_markup: { type: Number, default: 1.5 },
  ai_unlimited_price: { type: Number, default: 500000 },
  updated_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
}, { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } });

export type BillingSetting = InferSchemaType<typeof billingSettingSchema>;
const BillingSettingModel = model("billing_settings", billingSettingSchema);
export default BillingSettingModel;
