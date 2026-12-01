import { runAgent } from "./agent";
import { CoreClient, EventBuffer, RunContext } from "./core";
import { changedSince, commitAll, prepareWorktree, remoteFor, removeWorktree } from "./git";
import { buildPrompt, commitMessage, extractQuestion, SYSTEM_APPEND } from "./prompt";
import { detectTestCommand, runTests } from "./tests";

/**
 * Thực thi một lượt chạy trên máy (sprint 11):
 *   1. kiểm tra thư mục đang mở là đúng kho → tạo worktree cho nhánh của lượt chạy;
 *   2. báo bắt đầu, chạy agent trong worktree (giới hạn workspace/lệnh, số lượt, ngân sách, thời gian), gửi log theo lô,
 *      nhịp tim 30 giây (thấy CANCELLED thì dừng);
 *   3. agent hỏi → NEEDS_INFO; lỗi → ERROR; xong → commit, chạy test độc lập, báo kết quả → PUSHING (sprint 12 đẩy nhánh, mở PR).
 */
export interface RunnerDeps {
  core: CoreClient;
  gatewayBaseUrl: string;
  token: () => Promise<string | null>;
  workspaceRoot: string;
  model?: string;
  testCommand?: string | null;
  author: { name: string; email: string };
  log: (line: string) => void;
  /** sprint 12: đẩy nhánh sau khi agent xong */
  afterFinish?: (ctx: RunContext, worktree: string, remote: string) => Promise<void>;
}

export async function executeRun(ctx: RunContext, d: RunnerDeps): Promise<"done" | "question" | "error" | "cancelled" | "released"> {
  const id = ctx.run.id;
  const events = new EventBuffer((batch) => d.core.events(id, batch));
  const say = (type: string, message: string, data?: unknown) => { d.log(message); events.push(type, message, data); };

  const remote = await remoteFor(d.workspaceRoot, ctx.run.repo.full_name);
  if (!remote) {
    await d.core.release(id, `Thư mục đang mở không phải kho ${ctx.run.repo.full_name}`);
    d.log(`Bỏ qua: mở kho ${ctx.run.repo.full_name} trong VS Code để chạy task này.`);
    return "released";
  }

  let worktree: string;
  try {
    say("git", `Chuẩn bị worktree nhánh ${ctx.run.branch} từ ${remote}/${ctx.run.repo.base_branch}`);
    worktree = await prepareWorktree(d.workspaceRoot, remote, ctx.run.repo.base_branch, ctx.run.branch, id);
  } catch (e) {
    await d.core.fail(id, `Không chuẩn bị được mã nguồn: ${(e as Error).message}`);
    return "error";
  }

  const abort = new AbortController();
  let cancelled = false;
  const beat = setInterval(() => {
    d.core.heartbeat(id).then((s) => {
      if (s?.status === "CANCELLED") { cancelled = true; abort.abort(); }
    }).catch(() => undefined);
  }, 30_000);
  const timeout = setTimeout(() => abort.abort(), ctx.limits.timeoutMin * 60_000);

  try {
    const token = await d.token();
    if (!token) throw new Error("Phiên thiết bị đã hết, hãy đăng nhập lại");
    let started = false;
    const result = await runAgent({
      cwd: worktree, prompt: buildPrompt(ctx), systemAppend: SYSTEM_APPEND, model: d.model,
      maxTurns: ctx.limits.maxTurns, maxBudgetUsd: ctx.limits.maxBudgetUsd, abort,
      gateway: { baseUrl: d.gatewayBaseUrl, token },
      resume: ctx.run.status === "CLAIMED" && ctx.resumeSessionId ? ctx.resumeSessionId : undefined,
      onSession: (sessionId) => { if (!started) { started = true; void d.core.start(id, sessionId); } },
      onLog: (l) => say("log", l),
      onDenied: (tool, reason) => events.push("denied", `${tool}: ${reason}`),
    });
    if (!started) await d.core.start(id, result.sessionId);
    if (cancelled) { say("warning", "Đã huỷ từ ForgeAI"); return "cancelled"; }
    if (abort.signal.aborted) throw new Error(`Quá thời gian ${ctx.limits.timeoutMin} phút`);

    const question = extractQuestion(result.text);
    if (question) {
      await events.flush();
      await d.core.question(id, question, result.sessionId);
      return "question";
    }
    if (!result.ok) throw new Error(result.subtype === "error_max_budget_usd" ? `Hết ngân sách ${ctx.limits.maxBudgetUsd} USD` : result.subtype === "error_max_turns" ? `Quá ${ctx.limits.maxTurns} lượt` : result.text || result.subtype);

    const commit = await commitAll(worktree, commitMessage(ctx), d.author);
    const files = await changedSince(worktree, remote, ctx.run.repo.base_branch);
    if (!files.length) throw new Error("Agent không thay đổi file nào");

    const cmd = detectTestCommand(worktree, d.testCommand);
    let tests: unknown = null;
    if (cmd) {
      say("test", `Chạy test: ${cmd}`);
      const t = await runTests(cmd, worktree, ctx.limits.testTimeoutMin * 60_000);
      tests = t;
      say("test", t.ok ? `Test đạt (${t.passed ?? "?"} đạt)` : `Test KHÔNG đạt: ${t.timedOut ? "quá thời gian" : `${t.failed ?? "?"} hỏng, mã thoát ${t.exitCode}`}`, { passed: t.passed, failed: t.failed, skipped: t.skipped });
    } else {
      say("warning", "Không nhận ra lệnh test của dự án (đặt forgeai.testCommand)");
    }
    await events.flush();
    await d.core.finish(id, { summary: result.text, filesChanged: files, tests, turns: result.turns, commitSha: commit.sha, sessionId: result.sessionId });
    if (d.afterFinish) await d.afterFinish(ctx, worktree, remote);
    return "done";
  } catch (e) {
    await events.flush();
    if (cancelled) return "cancelled";
    await d.core.fail(id, (e as Error).message).catch(() => undefined);
    return "error";
  } finally {
    clearInterval(beat);
    clearTimeout(timeout);
    await events.flush();
    // giữ worktree khi cần người xem lại (lỗi/hỏi); xong thì dọn sau khi đã đẩy nhánh (sprint 12)
    if (cancelled) await removeWorktree(d.workspaceRoot, worktree);
  }
}
