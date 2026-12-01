import AiGroup from "../../../../../internal/model/ai_resource_group";
import AiRun from "../../../../../internal/model/ai_run";
import Usecase from "../../../../../internal/model/usecase";
import logger from "../../../../../lib/logger";
import { addEvent, RunError, transition, view } from "../../ai_runs/domain/service";
import { testcasesWithCodes } from "../../ci/domain/service";
import { latestSpecVersion, lineageOf, usecaseLines } from "../../work/domain/requirements";

/**
 * API cho thiết bị chạy agent (sprint 11). Thiết bị chỉ thấy lượt chạy của chính người dùng, và chỉ thao tác được lượt
 * chạy nó đã nhận. Mỗi người chạy song song tối đa `max_concurrent_runs` của nhóm tài nguyên (mặc định 1).
 */
const BUSY = ["CLAIMED", "RUNNING", "PUSHING"];
export const STALE_MS = 10 * 60_000;

/** Giới hạn mặc định của một lượt chạy (thiết bị áp dụng; Lõi còn chặn ngân sách ở proxy). */
export const RUN_LIMITS = { maxTurns: 80, timeoutMin: 45, maxBudgetUsd: 5, testTimeoutMin: 15 };

async function concurrencyLimit(userId: string): Promise<number> {
  const g: any = (await AiGroup.findOne({ user_ids: userId }).select("max_concurrent_runs").lean()) ?? (await AiGroup.findOne({ is_default: true }).select("max_concurrent_runs").lean());
  return Math.max(1, Number(g?.max_concurrent_runs) || 1);
}

export async function claimNext(userId: string, deviceId: string): Promise<any | null> {
  const busy = await AiRun.countDocuments({ runner_id: userId, status: { $in: BUSY } });
  if (busy >= (await concurrencyLimit(userId))) return null;
  const now = new Date();
  const run: any = await AiRun.findOneAndUpdate(
    { runner_id: userId, status: "QUEUED" },
    { $set: { status: "CLAIMED", device_id: deviceId, claimed_at: now, heartbeat_at: now, updated_at: now, error: null },
      $push: { events: { $each: [{ at: now, type: "status", message: "Thiết bị đã nhận việc", data: { from: "QUEUED", to: "CLAIMED", deviceId } }], $slice: -300 } } },
    { sort: { created_at: 1 }, new: true },
  ).lean();
  return run ? context(run) : null;
}

/** Ngữ cảnh agent cần: task, đặc tả use case hiện hành, yêu cầu thêm, kho/nhánh, góp ý review của lượt trước. */
export async function context(run: any) {
  let usecase: { name: string; version: string | null; text: string } | null = null;
  if (run.task?.usecase_id) {
    const version = await latestSpecVersion(String(run.project_id));
    if (version) {
      const rows: any[] = await Usecase.find({ version_id: version.id }).lean();
      const uc = rows.find((u) => lineageOf(u) === run.task.usecase_id);
      if (uc) usecase = { name: String(uc.name ?? ""), version: version.number, text: usecaseLines(uc).join("\n") };
    }
  }
  // góp ý review: bình luận đã gắn vào chính lượt chạy tiếp; nếu không có (tạo tay) thì lấy review "yêu cầu sửa" của lượt trước
  let review: Array<{ author: string; body: string; url: string | null }> = (run.events ?? [])
    .filter((e: any) => e.type === "review_comment")
    .map((e: any) => ({ author: e.data?.author ?? "", body: e.data?.body ?? e.message, url: e.data?.url ?? null }));
  if (!review.length && run.parent_run_id) {
    const parent: any = await AiRun.findById(run.parent_run_id).select("events").lean();
    review = (parent?.events ?? [])
      .filter((e: any) => e.type === "review" && e.data?.body && /yêu cầu sửa/.test(e.message))
      .map((e: any) => ({ author: e.message.split(":")[0], body: e.data.body, url: e.data.url ?? null }));
  }
  // test case của use case kèm mã TC-XXXXXX: agent đặt mã vào tên test để CI nối kết quả về đặc tả (sprint 13)
  let testcases: Array<{ code: string; title: string }> = [];
  if (run.task?.usecase_id) {
    // test case trỏ tới use case bằng _id của phiên bản nào đó hoặc bằng lineage: gom mọi _id cùng lineage
    const lineage = String(run.task.usecase_id);
    const same: any[] = await Usecase.find({ project_id: run.project_id, $or: [{ lineage_id: lineage }, ...(/^[a-f0-9]{24}$/i.test(lineage) ? [{ _id: lineage }] : [])] }).select("_id").lean();
    const ids = new Set([lineage, ...same.map((u) => String(u._id))]);
    testcases = (await testcasesWithCodes(String(run.project_id)).catch(() => [])).filter((t) => t.usecaseIds.some((x) => ids.has(x))).slice(0, 50);
  }
  const answers = (run.events ?? []).filter((e: any) => e.type === "answer").map((e: any) => e.message);
  return {
    run: view(run),
    usecase,
    review,
    testcases: testcases.map((t) => ({ code: t.code, title: t.title })),
    answers,
    limits: { ...RUN_LIMITS, maxBudgetUsd: run.budget_usd ?? RUN_LIMITS.maxBudgetUsd },
    resumeSessionId: run.session_id ?? null,
  };
}

/** Lượt chạy phải thuộc người dùng và đúng thiết bị đã nhận. */
export async function ownRun(userId: string, deviceId: string, runId: string): Promise<any> {
  const run: any = /^[a-f0-9]{24}$/i.test(runId) ? await AiRun.findById(runId).lean() : null;
  if (!run || String(run.runner_id) !== userId) throw new RunError(404, "RUN_NOT_FOUND", "Không tìm thấy lượt chạy");
  if (run.device_id && String(run.device_id) !== deviceId) throw new RunError(409, "RUN_ON_OTHER_DEVICE", "Lượt chạy đang ở thiết bị khác");
  return run;
}

export async function heartbeat(runId: string): Promise<{ status: string }> {
  const r: any = await AiRun.findOneAndUpdate({ _id: runId }, { $set: { heartbeat_at: new Date() } }, { new: true }).select("status").lean();
  return { status: r?.status ?? "UNKNOWN" };
}

export async function start(runId: string, sessionId: string | null) {
  return view(await transition(runId, "RUNNING", { message: "Agent bắt đầu làm", set: { started_at: new Date(), heartbeat_at: new Date(), ...(sessionId ? { session_id: sessionId } : {}) } }));
}

export async function report(runId: string, events: Array<{ type?: string; message?: string; data?: unknown }>): Promise<void> {
  for (const e of events.slice(0, 50)) {
    const type = ["log", "tool", "denied", "test", "git", "warning"].includes(String(e.type)) ? String(e.type) : "log";
    await addEvent(runId, type, String(e.message ?? "").slice(0, 4000), e.data ?? null);
  }
  await AiRun.updateOne({ _id: runId }, { $set: { heartbeat_at: new Date() } });
}

export async function ask(runId: string, question: string, sessionId?: string | null) {
  return view(await transition(runId, "NEEDS_INFO", { message: `Agent cần thông tin: ${question.slice(0, 300)}`, set: { question: question.slice(0, 4000), ...(sessionId ? { session_id: sessionId } : {}) } }));
}

export interface FinishBody { summary?: string; filesChanged?: string[]; tests?: unknown; turns?: number; commitSha?: string | null; sessionId?: string | null }

/** Agent làm xong trên máy: chuyển sang đẩy nhánh/mở PR (sprint 12). */
export async function finish(runId: string, b: FinishBody) {
  const set: Record<string, unknown> = {
    "result.summary": String(b.summary ?? "").slice(0, 20000),
    "result.files_changed": (Array.isArray(b.filesChanged) ? b.filesChanged : []).map(String).slice(0, 500),
    "result.tests": b.tests ?? null,
    "result.turns": Number(b.turns) || 0,
    question: null,
  };
  if (b.sessionId) set.session_id = b.sessionId;
  return view(await transition(runId, "PUSHING", { message: `Agent xong${b.commitSha ? ` (commit ${String(b.commitSha).slice(0, 7)})` : ""}: đẩy nhánh, mở PR`, set, data: { commitSha: b.commitSha ?? null } }));
}

export async function fail(runId: string, error: string) {
  return view(await transition(runId, "ERROR", { message: `Lỗi: ${error.slice(0, 300)}`, set: { error: error.slice(0, 4000) } }));
}

/** Thiết bị trả việc chưa bắt đầu (mất mạng, sai kho…) để thiết bị khác/lần sau nhận. */
export async function release(runId: string, reason: string) {
  return view(await transition(runId, "QUEUED", { message: `Thiết bị trả việc: ${reason.slice(0, 300)}`, set: { device_id: null, claimed_at: null } }));
}

/** Lượt chạy không còn nhịp tim từ thiết bị quá 10 phút → Lỗi (người dùng chạy lại được). */
export async function sweepStale(now = Date.now()): Promise<number> {
  const stale: any[] = await AiRun.find({ status: { $in: BUSY }, heartbeat_at: { $lt: new Date(now - STALE_MS) } }).select("_id").lean();
  let n = 0;
  for (const r of stale) {
    try {
      await transition(String(r._id), "ERROR", { message: "Mất liên lạc với thiết bị quá 10 phút", set: { error: "Mất liên lạc với thiết bị (VS Code đã tắt hoặc mất mạng)" } });
      n++;
    } catch { /* đã đổi trạng thái trong lúc quét */ }
  }
  return n;
}

let timer: NodeJS.Timeout | null = null;
export function startRunWatchdog(): void {
  if (timer) return;
  timer = setInterval(() => { sweepStale().then((n) => n && logger.info(`[agent] ${n} lượt chạy mất liên lạc → ERROR`)).catch((e) => logger.warn(`[agent] watchdog: ${e.message}`)); }, 60_000);
  timer.unref();
}
