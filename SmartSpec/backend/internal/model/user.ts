import { toInteger } from "lodash";
import { InferSchemaType, model, Schema } from "mongoose";
import { attachCoreUserHooks } from "../hooks/core-changed";

const userSchema = new Schema({
  email: { type: String, required: true, unique: true }, 
  password: {
    type: String,
  },
  name: { type: String }, 
  system_role: {
    type: String,
    enum: ["ADMIN", "PARTICIPANT"],
    default: "PARTICIPANT",
  },
  email_verified: { type: Boolean, default: false },
  // Khi mật khẩu được đổi lần cuối. So sánh với WorkHub để mật khẩu đổi ở một bên được bên kia nhận, và mật khẩu cũ không bao giờ sống lại.
  password_changed_at: { type: Date, default: null },
  // Mật khẩu tạm do Admin cấp/đặt lại: đăng nhập xong phải đổi mới dùng được hệ thống (token mang pwd_change).
  must_change_password: { type: Boolean, default: false },
  // Admin đặt: số dự án tối đa được làm việc cùng lúc (tự tạo + được chia sẻ; null = không giới hạn) và giá thuê bao/tháng
  // (null = theo giá mặc định ở cài đặt doanh thu). Xem shared/projectQuota.ts, features/admin/domain/finance.ts.
  max_projects: { type: Number, default: null },
  monthly_price: { type: Number, default: null },
  plan_id: { type: Schema.Types.ObjectId, ref: "account_plans", default: null }, // gói tài khoản; null = Tuỳ chỉnh
  status: {
    type: String,
    enum: ["ACTIVE", "INACTIVE"],
    default: "ACTIVE",
  },
  setting: {
    language: { type: String, default: "vi" },
    theme: { type: String, default: "light" },
    selectedModel: { type: String, default: null }, // ✅ Model LLM được user chọn
    pinned_projects: { type: Schema.Types.Mixed }, // string[]: dự án ghim lên đầu trang chủ (kiểm tra ở PUT /me/preferences)
    email_off: { type: Schema.Types.Mixed }, // loại email không bắt buộc đã tắt (shared/emailPrefs.ts)
  },
  bio: String,
  avatar_url: String,
  phone: String,
  isTwoFactorEnabled: { type: Boolean, default: false },
  gender: String,
  dob: Date,
  accessToken: String,
  refreshToken: String,
  provider: { type: String, enum: ["LOCAL", "GOOGLE"], default: "LOCAL" },
  created_at: { type: Date, default: Date.now }, // Ngày tạo tài khoản
  updated_at: { type: Date },
});

attachCoreUserHooks(userSchema); // email/tên/khoá đổi → sự kiện Lõi → Công việc

type userSchemaInferType = InferSchemaType<typeof userSchema>;
export default model<userSchemaInferType>("users", userSchema);
