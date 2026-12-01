import { InferSchemaType, model, Schema } from "mongoose";

/** Một lần CI báo kết quả test (artifact JUnit của GitHub Actions, hoặc CI tự gửi lên). Chỉ lưu kết quả, không lưu mã. */
const caseSchema = new Schema({
  name: { type: String, default: "" },
  classname: { type: String, default: "" },
  status: { type: String, enum: ["passed", "failed", "error", "skipped"], required: true },
  time: { type: Number, default: 0 },
  message: { type: String, default: null },
  codes: { type: [String], default: [] }, // mã test case tìm thấy trong tên test
}, { _id: false });

const ciReportSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true, index: true },
  source: { type: String, enum: ["github_actions", "upload"], required: true },
  repo: { type: String, default: null },
  branch: { type: String, default: null },
  sha: { type: String, default: null },
  workflow_run_id: { type: Number, default: null },
  url: { type: String, default: null },
  run_id: { type: Schema.Types.ObjectId, ref: "ai_runs", default: null },
  totals: { total: Number, passed: Number, failed: Number, skipped: Number, durationSec: Number },
  matched: { type: Number, default: 0 }, // số test case trong đặc tả khớp được
  unknown_codes: { type: [String], default: [] }, // mã có trong test nhưng không có trong đặc tả
  cases: { type: [caseSchema], default: [] },
  uploaded_by: { type: Schema.Types.ObjectId, ref: "users", default: null },
  created_at: { type: Date, default: Date.now, index: true },
});
ciReportSchema.index({ project_id: 1, created_at: -1 });
ciReportSchema.index({ workflow_run_id: 1 }, { unique: true, partialFilterExpression: { workflow_run_id: { $type: "number" } } });

export default model<InferSchemaType<typeof ciReportSchema>>("ci_reports", ciReportSchema);
