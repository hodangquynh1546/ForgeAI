import AiRun from "../../../../../internal/model/ai_run";
import logger from "../../../../../lib/logger";
import env from "../../../utils/env";
import { callWork } from "../../core/workClient";
import { openOrUpdatePr, reviewComments } from "../../github/domain/pr";
import { onFollowUp, RunPatch } from "../../github/domain/webhook";
import { addEvent, RunError, transition, view } from "./service";
import { ACTIVE } from "./states";

/**
 * Sprint 12: sau khi thiết bị đẩy nhánh → mở PR và gửi kết quả về task; trả lời câu hỏi (NEEDS_INFO), chạy lại khi lỗi;
 * lượt chạy tiếp từ bình luận review (tay hoặc tự động khi reviewer "Request changes").
 */
export const taskUrl = (run: any) => `${env.CLIENT_URL.replace(/\/$/, "")}/project/${run.project_id}/work/issues/${run.task?.work_issue_id}`;

/** Bình luận kết quả lên task ở Công việc (best-effort: lỗi chỉ ghi log). */
async function postToTask(run: any, body: string): Promise<void> {
  const r = await callWork("POST", `/api/integrations/core/issues/${encodeURIComponent(run.task.work_issue_id)}/comments`, { coreUserId: String(run.requested_by), body });
  if (!r.ok && !r.skipped) logger.warn(`[ai-run] không gửi được kết quả về task ${run.task.key}: HTTP ${r.status}`);
}

/** Thiết bị báo đã đẩy nhánh: mở PR (hoặc cập nhật PR của nhánh) → PR_OPEN, gửi kết quả về task. */
export async function afterPush(runId: string, headSha: string | null): Promise<any> {
  const run: any = await AiRun.findById(runId).lean();
  if (!run) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (run.status !== "PUSHING") throw new RunError(409, "INVALID_TRANSITION", `Lượt chạy đang ${run.status}`);
  let pr;
  try {
    pr = await openOrUpdatePr(run, taskUrl(run));
  } catch (e) {
    const msg = `Không mở được PR: ${(e as Error).message}`;
    await transition(runId, "ERROR", { message: msg, set: { error: msg } });
    throw new RunError(502, "PR_FAILED", msg);
  }
  const updated = await transition(runId, "PR_OPEN", {
    message: pr.created ? `Đã mở PR #${pr.number}` : `Đã cập nhật PR #${pr.number}`,
    set: { "pr.number": pr.number, "pr.url": pr.url, "pr.state": "open", "pr.head_sha": headSha ?? pr.headSha },
  });
  const t = run.result?.tests;
  const tests = t ? (t.ok ? `test đạt${t.passed != null ? ` (${t.passed})` : ""}` : `test KHÔNG đạt${t.failed != null ? ` (${t.failed} hỏng)` : ""}`) : "chưa chạy test";
  void postToTask(run, `🤖 AI agent ${pr.created ? "đã mở" : "đã cập nhật"} PR #${pr.number}: ${pr.url}\n${tests} · ${(run.result?.files_changed ?? []).length} file.\n\n${String(run.result?.summary ?? "").slice(0, 3000)}\n\nCần review và merge trên GitHub; task chưa được đánh dấu xong.`);
  return view(updated);
}

/** Người giao trả lời câu hỏi của agent → xếp hàng lại (thiết bị chạy tiếp phiên cũ nếu còn). */
export async function answer(runId: string, userId: string, text: string): Promise<any> {
  const run: any = await AiRun.findById(runId).select("status").lean();
  if (!run) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (run.status !== "NEEDS_INFO") throw new RunError(409, "NOT_WAITING", "Lượt chạy không chờ câu trả lời");
  await addEvent(runId, "answer", text.slice(0, 4000), { by: userId });
  return view(await transition(runId, "QUEUED", { message: "Đã trả lời, xếp hàng chạy tiếp", set: { question: null } }));
}

/** Chạy lại lượt bị lỗi (cùng nhánh, cùng ngữ cảnh). */
export async function retry(runId: string, userId: string): Promise<any> {
  const run: any = await AiRun.findById(runId).select("status attempt").lean();
  if (!run) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (run.status !== "ERROR") throw new RunError(409, "NOT_FAILED", "Chỉ chạy lại được lượt bị lỗi");
  return view(await transition(runId, "QUEUED", { message: "Chạy lại", set: { error: null, device_id: null, claimed_at: null, finished_at: null, attempt: (run.attempt ?? 1) + 1 }, data: { by: userId } }));
}

/** Lượt chạy tiếp trên cùng nhánh/PR, mang góp ý review làm yêu cầu (không cần gọi lại Công việc). */
export async function createFollowUp(parentId: string, opts: { requestedBy: string; instructions: string; reviewComments?: Array<{ author: string; body: string; url?: string | null }> }): Promise<any> {
  const parent: any = await AiRun.findById(parentId).lean();
  if (!parent) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (parent.status !== "PR_OPEN" || !parent.pr?.number) throw new RunError(409, "NO_OPEN_PR", "Chỉ chạy tiếp được khi PR đang mở");
  const active = await AiRun.findOne({ project_id: parent.project_id, "task.work_issue_id": parent.task.work_issue_id, status: { $in: ACTIVE } }).select("_id").lean();
  if (active) throw new RunError(409, "RUN_ACTIVE", "Task đang có lượt chạy khác");
  const attempt = (await AiRun.countDocuments({ project_id: parent.project_id, "task.work_issue_id": parent.task.work_issue_id })) + 1;
  const run = await AiRun.create({
    project_id: parent.project_id, task: parent.task, requested_by: opts.requestedBy, runner_id: parent.runner_id,
    instructions: opts.instructions.slice(0, 20000), parent_run_id: parent._id, attempt,
    repo: parent.repo, branch: parent.branch, pr: parent.pr, budget_usd: parent.budget_usd ?? null,
    events: [
      { type: "status", message: "Tạo lượt chạy tiếp từ review", data: { status: "QUEUED", parent: String(parent._id) } },
      ...(opts.reviewComments ?? []).map((c) => ({ type: "review_comment", message: c.body.slice(0, 4000), data: { author: c.author, body: c.body.slice(0, 4000), url: c.url ?? null } })),
    ],
  });
  return view(run.toObject());
}

/** Reviewer "Request changes" trên PR của agent → tự tạo lượt chạy tiếp (tắt bằng AI_AUTO_FOLLOW_UP=false). */
export async function onReviewChangesRequested(runId: string, patch: RunPatch, payload: any): Promise<void> {
  if (process.env.AI_AUTO_FOLLOW_UP === "false") return;
  if (payload?.review?.user?.type === "Bot") return;
  const run: any = await AiRun.findById(runId).lean();
  if (!run || run.status !== "PR_OPEN") return;
  const reviewer = payload?.review?.user?.login ?? "reviewer";
  const inline = payload?.review?.id && patch.prNumber ? await reviewComments(run, patch.prNumber, payload.review.id).catch(() => []) : [];
  const comments = [
    ...(payload?.review?.body ? [{ author: reviewer, body: String(payload.review.body), url: payload.review.html_url ?? null }] : []),
    ...inline.map((c) => ({ author: reviewer, body: `${c.path}${c.line ? `:${c.line}` : ""} — ${c.body}`, url: null })),
  ];
  if (!comments.length) return;
  try {
    const child = await createFollowUp(runId, { requestedBy: String(run.requested_by), instructions: `Sửa theo yêu cầu review của ${reviewer} trên PR #${patch.prNumber}.`, reviewComments: comments });
    await addEvent(runId, "follow_up", `Tự tạo lượt chạy tiếp ${child.id} từ review của ${reviewer}`, { childRunId: child.id });
  } catch (e) {
    logger.info(`[ai-run] không tạo lượt chạy tiếp: ${(e as Error).message}`);
  }
}

let registered = false;
export function registerFollowUps(): void {
  if (registered) return;
  registered = true;
  onFollowUp("review_changes_requested", onReviewChangesRequested);
}
