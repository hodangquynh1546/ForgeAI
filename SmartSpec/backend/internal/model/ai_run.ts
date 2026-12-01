import { InferSchemaType, model, Schema } from "mongoose";

/**
 * Một lượt chạy AI coding agent cho một task (sprint 10). Mã nguồn ở GitHub; ForgeAI chỉ lưu tham chiếu (nhánh, PR,
 * kết quả CI) và kết quả tóm tắt. Vòng đời: xem `features/ai_runs/domain/states.ts`.
 */
export const RUN_STATUSES = [
  "QUEUED", // chờ thiết bị của người được giao nhận
  "CLAIMED", // thiết bị đã nhận, đang chuẩn bị (clone/checkout)
  "RUNNING", // agent đang làm
  "PUSHING", // đẩy nhánh, mở PR
  "PR_OPEN", // PR đã mở, chờ CI/review
  "NEEDS_INFO", // agent cần người trả lời
  "ERROR", // lỗi (có lý do), có thể chạy lại
  "CANCELLED",
  "MERGED", // PR đã merge (người merge, không phải AI)
  "CLOSED", // PR đóng không merge
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

const eventSchema = new Schema({
  at: { type: Date, default: Date.now },
  type: { type: String, required: true }, // status, log, test, ci, review, pr, error, question
  message: { type: String, default: "" },
  data: { type: Schema.Types.Mixed, default: null },
}, { _id: false });

const aiRunSchema = new Schema({
  project_id: { type: Schema.Types.ObjectId, ref: "projects", required: true, index: true },
  task: {
    work_issue_id: { type: String, required: true },
    key: { type: String, default: null },
    title: { type: String, default: "" },
    type: { type: String, default: null },
    usecase_id: { type: String, default: null },
    spec_version: { type: String, default: null },
    description: { type: String, default: "" },
    acceptance_criteria: { type: String, default: "" },
    subtasks: { type: [String], default: [] }, // tiêu đề việc con (ngữ cảnh cho agent)
  },
  requested_by: { type: Schema.Types.ObjectId, ref: "users", required: true, index: true },
  // người chạy (thiết bị của họ nhận việc); mặc định = người yêu cầu
  runner_id: { type: Schema.Types.ObjectId, ref: "users", required: true, index: true },
  device_id: { type: Schema.Types.ObjectId, ref: "devices", default: null },
  status: { type: String, enum: RUN_STATUSES, default: "QUEUED", index: true },
  instructions: { type: String, default: "", maxlength: 20000 },
  parent_run_id: { type: Schema.Types.ObjectId, ref: "ai_runs", default: null }, // chạy tiếp từ review
  attempt: { type: Number, default: 1 },
  repo: {
    full_name: { type: String, required: true },
    installation_id: { type: Number, required: true },
    base_branch: { type: String, default: "main" },
  },
  branch: { type: String, required: true },
  session_id: { type: String, default: null }, // phiên Agent SDK (để chạy tiếp)
  pr: {
    number: { type: Number, default: null },
    url: { type: String, default: null },
    state: { type: String, default: null }, // open | closed | merged
    head_sha: { type: String, default: null },
    review_state: { type: String, default: null }, // approved | changes_requested | commented
  },
  ci: {
    status: { type: String, default: null }, // queued | in_progress | completed
    conclusion: { type: String, default: null }, // success | failure | cancelled | ...
    url: { type: String, default: null },
    head_sha: { type: String, default: null },
    updated_at: { type: Date, default: null },
  },
  result: {
    summary: { type: String, default: null },
    files_changed: { type: [String], default: [] },
    tests: { type: Schema.Types.Mixed, default: null }, // { command, passed, failed, skipped, output }
    turns: { type: Number, default: 0 },
    cost_usd: { type: Number, default: 0 }, // tổng theo Cổng AI (ApiUsage.run_id), cập nhật khi kết thúc
    tokens: { type: Number, default: 0 },
  },
  question: { type: String, default: null }, // NEEDS_INFO: câu hỏi của agent
  error: { type: String, default: null },
  budget_usd: { type: Number, default: null },
  events: { type: [eventSchema], default: [] },
  claimed_at: { type: Date, default: null },
  started_at: { type: Date, default: null },
  finished_at: { type: Date, default: null },
  heartbeat_at: { type: Date, default: null },
  created_at: { type: Date, default: Date.now },
  updated_at: { type: Date, default: Date.now },
});
aiRunSchema.index({ "repo.full_name": 1, branch: 1 });
aiRunSchema.index({ "repo.full_name": 1, "pr.number": 1 });
aiRunSchema.index({ project_id: 1, "task.work_issue_id": 1, created_at: -1 });
aiRunSchema.pre("save", function (next) { (this as any).updated_at = new Date(); next(); });

export type AiRunDoc = InferSchemaType<typeof aiRunSchema>;
export default model<AiRunDoc>("ai_runs", aiRunSchema);
