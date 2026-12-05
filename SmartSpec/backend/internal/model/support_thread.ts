import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Hộp thư hỗ trợ: mỗi người dùng một cuộc trò chuyện với quản trị viên (mọi admin dùng chung hộp thư).
 * Tin nhắn ở `support_messages`. Đóng xong, người dùng nhắn tiếp thì cuộc trò chuyện tự mở lại.
 */
const supportThreadSchema = new Schema(
  {
    user_id: { type: Schema.Types.ObjectId, ref: "users", required: true, unique: true },
    status: { type: String, enum: ["open", "pending", "closed"], default: "open" }, // pending: admin đã trả lời, chờ người dùng
    last_message_at: { type: Date, default: Date.now },
    last_preview: { type: String, default: "" },
    last_from: { type: String, enum: ["user", "admin", "system"], default: "user" },
    unread_user: { type: Number, default: 0 }, // tin admin gửi mà người dùng chưa đọc
    unread_admin: { type: Number, default: 0 }, // tin người dùng gửi mà admin chưa đọc
    assignee_id: { type: Schema.Types.ObjectId, ref: "users", default: null },
    user_seen_at: { type: Date, default: null },
    admin_seen_at: { type: Date, default: null },
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" }, collection: "support_threads" },
);
supportThreadSchema.index({ status: 1, last_message_at: -1 });

export type SupportThread = InferSchemaType<typeof supportThreadSchema>;
export default model("support_threads", supportThreadSchema);
