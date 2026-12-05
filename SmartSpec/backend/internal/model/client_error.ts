import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Lỗi JavaScript xảy ra trên trình duyệt người dùng (window.onerror, promise bị từ chối không ai bắt, lỗi Vue),
 * gộp theo dấu vân tay (thông điệp + vị trí đầu tiên của stack) để admin thấy lỗi nào xảy ra nhiều.
 * Giữ tối đa 500 nhóm (nhóm cũ nhất bị xoá khi đầy).
 */
const clientErrorSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    message: { type: String, required: true, maxlength: 500 },
    stack: { type: String, default: "", maxlength: 4000 },
    source: { type: String, enum: ["error", "promise", "vue"], default: "error" },
    page: { type: String, default: null, maxlength: 300 },
    agent: { type: String, default: null, maxlength: 200 },
    count: { type: Number, default: 1 },
    users: [{ type: Schema.Types.ObjectId, ref: "users" }], // tối đa 20 người gặp gần nhất
    last_at: { type: Date, default: Date.now },
    first_at: { type: Date, default: Date.now },
  },
  { collection: "client_errors" },
);
clientErrorSchema.index({ last_at: -1 });

export type ClientError = InferSchemaType<typeof clientErrorSchema>;
export default model("client_errors", clientErrorSchema);
