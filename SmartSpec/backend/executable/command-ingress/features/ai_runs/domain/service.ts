import { Types } from "mongoose";
import AiRun, { RunStatus } from "../../../../../internal/model/ai_run";
import ApiUsage from "../../../../../internal/model/api_usage";
import Notification from "../../../../../internal/model/notification";
import Project from "../../../../../internal/model/project";
import logger from "../../../../../lib/logger";
import { callWorkAs } from "../../core/workClient";
import { ACTIVE, branchName, canTransition } from "./states";
import { checkUserPolicy } from "../../ai_gateway/domain/userPolicy";

/**
 * AI Run (sprint 10): tạo lượt chạy cho một task ở Công việc, theo dõi trạng thái, dòng thời gian sự kiện. Thiết bị
 * nhận việc và báo kết quả qua API agent (sprint 11); GitHub webhook cập nhật PR/CI.
 */
export class RunError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    Object.setPrototypeOf(this, RunError.prototype);
  }
}

const MAX_EVENTS = 300;

export function view(run: any) {
  if (!run) return null;
  return {
    id: String(run._id), projectId: String(run.project_id), task: run.task, status: run.status,
    requestedBy: String(run.requested_by), runnerId: String(run.runner_id), deviceId: run.device_id ? String(run.device_id) : null,
    instructions: run.instructions, parentRunId: run.parent_run_id ? String(run.parent_run_id) : null, attempt: run.attempt,
    repo: run.repo, branch: run.branch, pr: run.pr, ci: run.ci, result: run.result, question: run.question, error: run.error,
    budgetUsd: run.budget_usd, events: run.events, createdAt: run.created_at, updatedAt: run.updated_at,
    claimedAt: run.claimed_at, startedAt: run.started_at, finishedAt: run.finished_at,
  };
}

export async function createRun(opts: {
  userId: string; bearer: string; projectId: string; issueId: string; instructions?: string; budgetUsd?: number | null; parentRunId?: string | null;
}) {
  // giới hạn AI riêng của tài khoản (Admin đặt) — kiểm tra trước mọi thứ khác để báo đúng lý do
  const policy = await checkUserPolicy(opts.userId, opts.projectId, "run");
  if (!policy.allowed) throw new RunError(403, policy.code!, policy.reason!);
  const project: any = await Project.findById(opts.projectId).select("repo work_link").lean();
  if (!project?.repo?.full_name) throw new RunError(409, "REPO_NOT_LINKED", "Dự án chưa liên kết kho GitHub");
  const r = await callWorkAs(opts.bearer, "GET", `/api/issues/${encodeURIComponent(opts.issueId)}`);
  if (!r.ok) throw new RunError(r.status === 404 || r.status === 403 ? 404 : 502, "TASK_NOT_FOUND", "Không đọc được task ở Công việc");
  const issue = r.body?.issue ?? r.body;
  if (project.work_link?.project_id && String(issue.projectId) !== String(project.work_link.project_id)) {
    throw new RunError(400, "TASK_OTHER_PROJECT", "Task không thuộc dự án này");
  }
  if (issue.status === "DONE") throw new RunError(409, "TASK_DONE", "Task đã xong");

  let parent: any = null;
  if (opts.parentRunId) {
    parent = await AiRun.findOne({ _id: opts.parentRunId, project_id: opts.projectId }).lean();
    if (!parent) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy trước");
  }
  const active = await AiRun.findOne({ project_id: opts.projectId, "task.work_issue_id": String(issue.id), status: { $in: ACTIVE } }).select("_id status").lean();
  if (active) throw new RunError(409, "RUN_ACTIVE", `Task đang có lượt chạy (${(active as any).status})`);

  const attempt = (await AiRun.countDocuments({ project_id: opts.projectId, "task.work_issue_id": String(issue.id) })) + 1;
  const run = await AiRun.create({
    project_id: opts.projectId,
    task: { work_issue_id: String(issue.id), key: issue.key ?? null, title: issue.title ?? "", type: issue.type ?? null, usecase_id: issue.spec?.usecaseId ?? null, spec_version: issue.spec?.specVersion ?? null,
      description: String(issue.description ?? "").slice(0, 20000), acceptance_criteria: String(issue.acceptanceCriteria ?? "").slice(0, 20000),
      subtasks: (r.body?.children ?? []).map((c: any) => `${c.key ?? ""} ${c.title ?? ""}`.trim()).slice(0, 50) },
    requested_by: opts.userId, runner_id: opts.userId,
    instructions: String(opts.instructions ?? "").slice(0, 20000),
    parent_run_id: parent?._id ?? null, attempt,
    repo: { full_name: project.repo.full_name, installation_id: project.repo.installation_id, base_branch: project.repo.default_branch || "main" },
    // chạy tiếp từ review: cùng nhánh/PR; chạy mới: nhánh riêng cho lần thử (attempt > 1 thêm hậu tố)
    branch: parent?.branch ?? branchName(issue.key, issue.title, attempt > 1 ? `r${attempt}` : undefined),
    pr: parent?.pr ?? undefined,
    budget_usd: opts.budgetUsd ?? null,
    events: [{ type: "status", message: parent ? "Tạo lượt chạy tiếp từ review" : "Đã xếp hàng, chờ thiết bị nhận việc", data: { status: "QUEUED" } }],
  });
  return view(run.toObject());
}

export async function listRuns(projectId: string, filter: { issueId?: string; status?: string; limit?: number }) {
  const q: Record<string, unknown> = { project_id: projectId };
  if (filter.issueId) q["task.work_issue_id"] = filter.issueId;
  if (filter.status) q.status = filter.status;
  const rows: any[] = await AiRun.find(q).select("-events").sort({ created_at: -1 }).limit(Math.min(filter.limit ?? 50, 200)).lean();
  return rows.map(view);
}

export async function getRun(runId: string) {
  return view(await AiRun.findById(runId).lean());
}

/**
 * Đổi trạng thái có kiểm tra vòng đời (nguyên tử: chỉ đổi khi trạng thái hiện tại vẫn là `from`), ghi sự kiện, báo
 * người yêu cầu khi cần họ chú ý (lỗi, cần thông tin, PR đã mở).
 */
export async function transition(runId: string, to: RunStatus, opts: { message?: string; set?: Record<string, unknown>; data?: unknown } = {}): Promise<any> {
  const run: any = await AiRun.findById(runId).lean();
  if (!run) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (!canTransition(run.status, to)) throw new RunError(409, "INVALID_TRANSITION", `Không chuyển được từ ${run.status} sang ${to}`);
  const now = new Date();
  const set: Record<string, unknown> = { ...opts.set, status: to, updated_at: now };
  if (["ERROR", "CANCELLED", "MERGED", "CLOSED"].includes(to)) set.finished_at = now;
  const updated: any = await AiRun.findOneAndUpdate(
    { _id: runId, status: run.status },
    { $set: set, $push: { events: { $each: [{ at: now, type: "status", message: opts.message ?? to, data: { from: run.status, to, ...(opts.data as object ?? {}) } }], $slice: -MAX_EVENTS } } },
    { new: true },
  ).lean();
  if (!updated) throw new RunError(409, "RUN_CHANGED", "Lượt chạy vừa đổi trạng thái, hãy tải lại");
  if (run.status !== to && ["ERROR", "NEEDS_INFO", "PR_OPEN"].includes(to)) void notify(updated, to).catch((e) => logger.warn(`[ai-run] notify: ${e.message}`));
  if (["ERROR", "CANCELLED", "MERGED", "CLOSED", "PR_OPEN"].includes(to)) void refreshCost(runId).catch(() => undefined);
  return updated;
}

export async function addEvent(runId: string, type: string, message: string, data?: unknown): Promise<void> {
  await AiRun.updateOne({ _id: runId }, { $set: { updated_at: new Date() }, $push: { events: { $each: [{ at: new Date(), type, message: String(message).slice(0, 4000), data: data ?? null }], $slice: -MAX_EVENTS } } });
}

export async function cancelRun(runId: string, userId: string) {
  const run: any = await AiRun.findById(runId).select("status requested_by runner_id").lean();
  if (!run) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  return view(await transition(runId, "CANCELLED", { message: "Người dùng huỷ", data: { by: userId } }));
}

/** Chi phí chính thức của lượt chạy = tổng ApiUsage có run_id (Cổng AI ghi). */
export async function refreshCost(runId: string): Promise<void> {
  const rows = await ApiUsage.aggregate([
    { $match: { run_id: String(runId), status: "success" } },
    { $group: { _id: null, cost: { $sum: "$cost_usd" }, tokens: { $sum: { $add: ["$prompt_tokens", "$completion_tokens"] } } } },
  ]);
  if (rows[0]) await AiRun.updateOne({ _id: runId }, { $set: { "result.cost_usd": Math.round(rows[0].cost * 1e6) / 1e6, "result.tokens": rows[0].tokens } });
}

async function notify(run: any, status: RunStatus): Promise<void> {
  const what = status === "ERROR" ? `lỗi: ${run.error ?? "không rõ"}` : status === "NEEDS_INFO" ? `cần thông tin: ${run.question ?? ""}` : `đã mở PR #${run.pr?.number ?? ""}`;
  await Notification.create({
    recipient_id: run.requested_by, type: "AI_RUN",
    title: `AI ${run.task?.key ?? "task"}: ${status === "PR_OPEN" ? "chờ review" : status === "ERROR" ? "lỗi" : "cần thông tin"}`,
    message: `${run.task?.title ?? ""} — ${what}`.slice(0, 1000),
    link: `/project/${run.project_id}/work/runs/${run._id}`,
  });
}

export const isObjectId = (v: unknown) => Types.ObjectId.isValid(String(v));
