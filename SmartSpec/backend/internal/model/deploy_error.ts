import { InferSchemaType, model, Schema } from "mongoose";

/** Nhóm lỗi do bản đã deploy gửi về (gom theo dấu vân tay: thông điệp chuẩn hoá + khung stack đầu tiên). */
const sampleSchema = new Schema({ at: Date, url: String, user_agent: String, release: String, environment: String }, { _id: false });

const deployErrorSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true },
  fingerprint: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, default: null }, // TypeError…
  stack: { type: String, default: null },
  environment: { type: String, default: null },
  release: { type: String, default: null }, // phiên bản lần gặp gần nhất
  count: { type: Number, default: 1 },
  first_seen: { type: Date, default: Date.now },
  last_seen: { type: Date, default: Date.now, index: true },
  status: { type: String, enum: ["OPEN", "IGNORED", "RESOLVED"], default: "OPEN" },
  bug: { type: new Schema({ issue_id: String, key: String }, { _id: false }), default: null },
  samples: { type: [sampleSchema], default: [] }, // 5 lần gần nhất
});
deployErrorSchema.index({ project_id: 1, fingerprint: 1 }, { unique: true });
deployErrorSchema.index({ project_id: 1, last_seen: -1 });

export default model<InferSchemaType<typeof deployErrorSchema>>("deploy_errors", deployErrorSchema);
