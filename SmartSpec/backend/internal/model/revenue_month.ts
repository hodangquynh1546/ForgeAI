import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Doanh thu đã chốt của một tháng đã qua (tháng hiện tại luôn tính trực tiếp). Chốt lần đầu khi xem báo cáo sau khi tháng
 * kết thúc, để đổi giá/khoá tài khoản về sau không làm sai số liệu cũ.
 */
const revenueMonthSchema = new Schema({
  month: { type: String, required: true, unique: true }, // "YYYY-MM" (giờ Việt Nam)
  revenue: { type: Number, default: 0 },
  paying_users: { type: Number, default: 0 },
  currency: { type: String, default: "VND" },
  closed_at: { type: Date, default: Date.now },
});

export type RevenueMonth = InferSchemaType<typeof revenueMonthSchema>;
const RevenueMonthModel = model("revenue_months", revenueMonthSchema);
export default RevenueMonthModel;
