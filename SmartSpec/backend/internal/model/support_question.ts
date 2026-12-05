import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Câu hỏi bot hỗ trợ chưa trả lời được (không tìm thấy hướng dẫn, ngoài phạm vi, hoặc người dùng chuyển cho admin).
 * ẨN DANH: không lưu ai hỏi; gộp theo nội dung đã chuẩn hoá để admin thấy cần viết thêm hướng dẫn nào.
 */
const supportQuestionSchema = new Schema(
  {
    key: { type: String, required: true, unique: true }, // nội dung bỏ dấu, viết thường, gộp khoảng trắng
    text: { type: String, required: true, maxlength: 500 },
    reason: { type: String, enum: ["no_match", "out_of_scope", "handoff"], default: "no_match" },
    count: { type: Number, default: 1 },
    page: { type: String, default: null },
    last_at: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: "created_at", updatedAt: false }, collection: "support_questions" },
);
supportQuestionSchema.index({ last_at: -1 });

export type SupportQuestion = InferSchemaType<typeof supportQuestionSchema>;
export default model("support_questions", supportQuestionSchema);
