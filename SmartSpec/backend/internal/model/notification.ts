import { InferSchemaType, model, Schema } from "mongoose";

const notificationSchema = new Schema({
  recipient_id: { type: Schema.Types.ObjectId, ref: "users" },
  sender_id: { type: Schema.Types.ObjectId, ref: "users" },
  type: {
    type: String,
    enum: [
      "INVITATION",
      "TESTCASE",
      "PROJECT",
      "RESPOND TO INVITATION",
      "LEAVE THE PROJECT",
      "AI_QUOTA", // mức dùng AI chạm 80% / vượt quota (Cổng AI)
      "AI_RUN", // lượt chạy AI đổi trạng thái (lỗi, cần thông tin, chờ review)
      "SUPPORT", // quản trị viên trả lời tin nhắn hỗ trợ
      "MENTION", // được nhắc tên (@) trong bình luận use case / test case
    ],
    required: true,
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  is_read: { type: Boolean, default: false },
  link: { type: String },
  created_at: { type: Date, default: Date.now },
});

type notificationSchemaInferType = InferSchemaType<typeof notificationSchema>;
export default model<notificationSchemaInferType>(
  "notifications",
  notificationSchema
);
