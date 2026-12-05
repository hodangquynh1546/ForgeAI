import { InferSchemaType, model, Schema } from "mongoose";

/** Một tin trong cuộc trò chuyện hỗ trợ. `note` = ghi chú nội bộ của admin, người dùng không bao giờ thấy. */
const supportMessageSchema = new Schema(
  {
    thread_id: { type: Schema.Types.ObjectId, ref: "support_threads", required: true },
    from: { type: String, enum: ["user", "admin", "system", "note"], required: true },
    author_id: { type: Schema.Types.ObjectId, ref: "users", default: null },
    body: { type: String, required: true, maxlength: 4000 },
    // trang người dùng đang mở khi gửi (nếu họ cho phép): giúp admin tái hiện vấn đề
    context: {
      type: new Schema({ page: { type: String, default: null }, project_id: { type: String, default: null }, agent: { type: String, default: null } }, { _id: false }),
      default: null,
    },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false }, collection: "support_messages" },
);
supportMessageSchema.index({ thread_id: 1, created_at: -1 });

export type SupportMessage = InferSchemaType<typeof supportMessageSchema>;
export default model("support_messages", supportMessageSchema);
