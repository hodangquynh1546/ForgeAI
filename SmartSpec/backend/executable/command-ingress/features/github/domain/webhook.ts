import AiRun, { RunStatus } from "../../../../../internal/model/ai_run";
import GithubInstallation, { GithubDelivery } from "../../../../../internal/model/github_installation";
import Project from "../../../../../internal/model/project";
import logger from "../../../../../lib/logger";
import { addEvent, transition } from "../../ai_runs/domain/service";
import { canTransition } from "../../ai_runs/domain/states";
import { forgetInstallationToken } from "./app";

/**
 * Webhook GitHub App (sprint 10): PR mở/cập nhật/đóng/merge, review, CI (workflow_run / check_suite) → cập nhật AI Run
 * theo kho + nhánh; cài đặt bị gỡ/tạm dừng → đánh dấu. Mỗi delivery xử lý đúng một lần (X-GitHub-Delivery).
 */
export interface RunPatch {
  repo: string;
  branch?: string | null;
  prNumber?: number | null;
  set: Record<string, unknown>;
  status?: RunStatus;
  event: { type: string; message: string; data?: unknown };
  /** sprint 12/13 dùng: bình luận review cần agent chạy tiếp, báo cáo test của CI */
  followUp?: "review_changes_requested" | "ci_completed";
}

/** Sự kiện GitHub → thay đổi trên AI Run (hàm thuần, có test). null = không liên quan. */
export function runPatchFromEvent(event: string, p: any): RunPatch | null {
  const repo = p?.repository?.full_name;
  if (!repo) return null;
  if (event === "pull_request") {
    const pr = p.pull_request;
    if (!pr) return null;
    const base = { "pr.number": pr.number, "pr.url": pr.html_url, "pr.head_sha": pr.head?.sha ?? null };
    if (p.action === "closed") {
      const merged = !!pr.merged;
      return { repo, branch: pr.head?.ref, prNumber: pr.number, set: { ...base, "pr.state": merged ? "merged" : "closed" }, status: merged ? "MERGED" : "CLOSED",
        event: { type: "pr", message: merged ? `PR #${pr.number} đã được merge${pr.merged_by?.login ? ` bởi ${pr.merged_by.login}` : ""}` : `PR #${pr.number} đã đóng (không merge)` } };
    }
    if (["opened", "reopened", "synchronize", "ready_for_review", "edited"].includes(p.action)) {
      return { repo, branch: pr.head?.ref, prNumber: pr.number, set: { ...base, "pr.state": "open" }, status: "PR_OPEN",
        event: { type: "pr", message: p.action === "synchronize" ? `PR #${pr.number}: có commit mới (${String(pr.head?.sha ?? "").slice(0, 7)})` : `PR #${pr.number} ${p.action === "opened" ? "đã mở" : p.action === "reopened" ? "mở lại" : "cập nhật"}` } };
    }
    return null;
  }
  if (event === "pull_request_review" && p.action === "submitted") {
    const pr = p.pull_request;
    const state = String(p.review?.state ?? "").toLowerCase();
    return { repo, branch: pr?.head?.ref, prNumber: pr?.number, set: { "pr.review_state": state },
      event: { type: "review", message: `${p.review?.user?.login ?? "?"}: ${state === "approved" ? "đã duyệt" : state === "changes_requested" ? "yêu cầu sửa" : "bình luận"}`, data: { reviewId: p.review?.id, body: String(p.review?.body ?? "").slice(0, 4000), url: p.review?.html_url } },
      followUp: state === "changes_requested" ? "review_changes_requested" : undefined };
  }
  if (event === "workflow_run" || event === "check_suite") {
    const w = event === "workflow_run" ? p.workflow_run : p.check_suite;
    if (!w?.head_branch) return null;
    const name = event === "workflow_run" ? w.name : w.app?.name ?? "CI";
    const prNumber = w.pull_requests?.[0]?.number ?? null;
    return { repo, branch: w.head_branch, prNumber, set: { "ci.status": w.status ?? null, "ci.conclusion": w.conclusion ?? null, "ci.url": w.html_url ?? w.url ?? null, "ci.head_sha": w.head_sha ?? null, "ci.updated_at": new Date() },
      event: { type: "ci", message: w.status === "completed" ? `CI ${name}: ${w.conclusion}` : `CI ${name}: ${w.status}`, data: { id: w.id, name, runId: event === "workflow_run" ? w.id : null } },
      followUp: w.status === "completed" && event === "workflow_run" ? "ci_completed" : undefined };
  }
  return null;
}

type FollowUpHandler = (runId: string, patch: RunPatch, payload: any) => Promise<void>;
const followUps: Partial<Record<NonNullable<RunPatch["followUp"]>, FollowUpHandler>> = {};
/** Sprint 12/13 đăng ký xử lý review/CI tại đây (tránh phụ thuộc vòng). */
export function onFollowUp(kind: NonNullable<RunPatch["followUp"]>, fn: FollowUpHandler): void {
  followUps[kind] = fn;
}

async function applyPatch(patch: RunPatch, payload: any): Promise<number> {
  // ưu tiên số PR, sau đó nhánh; chỉ lượt chạy mới nhất trên nhánh đó
  const q: Record<string, unknown> = { "repo.full_name": patch.repo };
  if (patch.prNumber) q["pr.number"] = patch.prNumber;
  else if (patch.branch) q.branch = patch.branch;
  else return 0;
  let run: any = await AiRun.findOne(q).sort({ created_at: -1 }).lean();
  if (!run && patch.prNumber && patch.branch) run = await AiRun.findOne({ "repo.full_name": patch.repo, branch: patch.branch }).sort({ created_at: -1 }).lean();
  if (!run) return 0;
  const id = String(run._id);
  if (patch.status && patch.status !== run.status && canTransition(run.status, patch.status)) {
    await transition(id, patch.status, { message: patch.event.message, set: patch.set });
  } else {
    await AiRun.updateOne({ _id: id }, { $set: { ...patch.set, updated_at: new Date() } });
    await addEvent(id, patch.event.type, patch.event.message, patch.event.data);
  }
  if (patch.followUp && followUps[patch.followUp]) await followUps[patch.followUp]!(id, patch, payload).catch((e) => logger.warn(`[github] follow-up ${patch.followUp}: ${e.message}`));
  return 1;
}

async function installationEvent(event: string, p: any): Promise<void> {
  const id = Number(p.installation?.id);
  if (!id) return;
  if (event === "installation") {
    if (p.action === "deleted") {
      forgetInstallationToken(id);
      await GithubInstallation.updateOne({ installation_id: id }, { $set: { deleted_at: new Date(), updated_at: new Date() } });
      await Project.updateMany({ "repo.installation_id": id }, { $set: { repo: null } });
    } else if (p.action === "suspend" || p.action === "unsuspend") {
      forgetInstallationToken(id);
      await GithubInstallation.updateOne({ installation_id: id }, { $set: { suspended_at: p.action === "suspend" ? new Date() : null, updated_at: new Date() } });
    }
  }
  if (event === "installation_repositories" && p.action === "removed") {
    const removed = (p.repositories_removed ?? []).map((r: any) => r.full_name);
    if (removed.length) await Project.updateMany({ "repo.installation_id": id, "repo.full_name": { $in: removed } }, { $set: { repo: null } });
  }
}

type WorkflowHandler = (payload: any) => Promise<unknown>;
const completedHandlers = new Set<WorkflowHandler>();
const anyRunHandlers = new Set<WorkflowHandler>();
/** Sprint 13: mọi workflow_run hoàn tất của kho đã liên kết (mọi nhánh, không chỉ nhánh của agent) → đọc báo cáo test. */
export function onWorkflowCompleted(fn: WorkflowHandler): void {
  completedHandlers.add(fn);
}
/** Cổng 5: mọi workflow_run (requested / in_progress / completed) → trạng thái lượt deploy. */
export function onWorkflowRun(fn: WorkflowHandler): void {
  anyRunHandlers.add(fn);
}

/** Trả `true` khi đã xử lý, `false` khi là delivery trùng. */
export async function handleWebhook(event: string, deliveryId: string, payload: any): Promise<{ duplicate: boolean; runs: number }> {
  if (deliveryId) {
    try { await GithubDelivery.create({ _id: deliveryId, event }); } catch (e: any) {
      if (e?.code === 11000) return { duplicate: true, runs: 0 };
      throw e;
    }
  }
  if (event === "installation" || event === "installation_repositories") {
    await installationEvent(event, payload);
    return { duplicate: false, runs: 0 };
  }
  const patch = runPatchFromEvent(event, payload);
  const runs = patch ? await applyPatch(patch, payload) : 0;
  if (event === "workflow_run") {
    // tải artifact có thể lâu: không giữ webhook (GitHub chờ tối đa 10 giây)
    const handlers = Array.from(anyRunHandlers).concat(payload?.action === "completed" ? Array.from(completedHandlers) : []);
    for (const h of handlers) void h(payload).catch((e) => logger.warn(`[github] workflow_run handler: ${e.message}`));
  }
  return { duplicate: false, runs };
}
