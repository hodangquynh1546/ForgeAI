import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Thông báo toàn hệ thống do quản trị viên đăng (bảo trì, tính năng mới…): hiện thành dải băng trên đầu web của
 * người dùng trong khoảng [starts_at, ends_at]. `plan_ids` rỗng = mọi người; có giá trị = chỉ tài khoản thuộc các gói đó.
 */
const announcementSchema = new Schema(
  {
    title: { type: String, required: true, maxlength: 160 },
    body: { type: String, default: "", maxlength: 1000 },
    level: { type: String, enum: ["info", "warning", "success"], default: "info" },
    plan_ids: [{ type: Schema.Types.ObjectId, ref: "account_plans" }],
    starts_at: { type: Date, default: Date.now },
    ends_at: { type: Date, default: null },
    active: { type: Boolean, default: true },
    created_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, collection: "announcements" },
);
announcementSchema.index({ active: 1, starts_at: 1 });

export type Announcement = InferSchemaType<typeof announcementSchema>;
export default model("announcements", announcementSchema);
