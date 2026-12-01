import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Thiết bị của lập trình viên (VS Code chạy ForgeAI Agent). Đăng nhập kiểu "device code": extension xin mã, người dùng
 * duyệt mã trên web, extension nhận cặp token. Access token ngắn hạn (`fda_`, mặc định 1 giờ) chỉ dùng cho Cổng AI
 * (proxy) và API agent; refresh token (`fdr_`, 30 ngày) đổi mới mỗi lần dùng, dùng lại token cũ = bị đánh cắp → thu hồi
 * thiết bị. Chỉ lưu SHA-256.
 */
const deviceSchema = new Schema({
  user_id: { type: Schema.Types.ObjectId, ref: "users", required: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  platform: { type: String, default: null, maxlength: 100 },
  access_hash: { type: String, default: null, index: true },
  access_expires_at: { type: Date, default: null },
  refresh_hash: { type: String, default: null, index: true },
  refresh_expires_at: { type: Date, default: null },
  // refresh token vừa bị thay: dùng lại nó = token bị lộ
  previous_refresh_hash: { type: String, default: null, index: true },
  created_at: { type: Date, default: Date.now },
  last_used_at: { type: Date, default: null },
  last_ip: { type: String, default: null },
  revoked_at: { type: Date, default: null },
  revoked_reason: { type: String, default: null },
});

export type DeviceDoc = InferSchemaType<typeof deviceSchema>;
export const Device = model<DeviceDoc>("devices", deviceSchema);

/** Yêu cầu đăng nhập đang chờ người dùng duyệt (tự xoá khi hết hạn). */
const deviceAuthorizationSchema = new Schema({
  device_code_hash: { type: String, required: true, unique: true },
  user_code: { type: String, required: true, unique: true }, // ABCD-EFGH, người dùng gõ/nhìn trên web
  device_name: { type: String, required: true, maxlength: 100 },
  platform: { type: String, default: null, maxlength: 100 },
  status: { type: String, enum: ["pending", "approved", "denied", "consumed"], default: "pending" },
  user_id: { type: Schema.Types.ObjectId, ref: "users", default: null },
  last_polled_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  expires_at: { type: Date, required: true },
});
deviceAuthorizationSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export const DeviceAuthorization = model<InferSchemaType<typeof deviceAuthorizationSchema>>("device_authorizations", deviceAuthorizationSchema);
