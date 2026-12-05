import { runAgent } from "./agent";
import { runClaudeCli } from "./claudeCli";
import { CoreClient, EventBuffer, RunContext } from "./core";
import type { LiveEvent } from "./liveEvents";
import * as fs from "fs";
import { changedSince, commitAll, prepareWorktree, pushBranch, remoteFor, removeWorktree, worktreePath } from "./git";
import { buildPrompt, commitMessage, extractQuestion, SYSTEM_APPEND } from "./prompt";
import { detectTestCommand, runTests } from "./tests";

/**
 * Thực thi một lượt chạy trên máy (sprint 11):
 *   1. kiểm tra thư mục đang mở là đúng kho → tạo worktree cho nhánh của lượt chạy;
 *   2. báo bắt đầu, chạy agent trong worktree (giới hạn workspace/lệnh, số lượt, ngân sách, thời gian), gửi log theo lô,
 *      nhịp tim 30 giây (thấy CANCELLED thì dừng);
 *   3. agent hỏi → NEEDS_INFO; lỗi → ERROR; xong → commit, chạy test độc lập, báo kết quả → PUSHING;
 *   4. (sprint 12) xin token thu hẹp, đẩy nhánh, Lõi mở/cập nhật PR → PR_OPEN; dọn worktree.
 */
export interface RunnerDeps {
  core: CoreClient;
  gatewayBaseUrl: string;
  token: () => Promise<string | null>;
  workspaceRoot: string;
  model?: string;
  /** "gateway": Agent SDK qua Cổng AI của ForgeAI (mặc định); "claude-code": lệnh `claude` đã đăng nhập (Pro/Max) của chính người dùng */
  engine?: "gateway" | "claude-code";
  claudeBin?: string;
  testCommand?: string | null;
  author: { name: string; email: string };
  log: (line: string) => void;
  /** sự kiện trực tiếp cho khung theo dõi (không gửi lên Lõi) */
  onEvent?: (e: LiveEvent) => void;
  /** dừng từ giao diện (nút Dừng): huỷ ngay trên máy, không chờ nhịp tim */
  signal?: AbortSignal;
}

/** Chạy tiếp phiên cũ sau khi người giao trả lời: chỉ cần gửi câu trả lời. */
const resumePrompt = (ctx: RunContext) => `Trả lời cho câu hỏi của bạn:\n${ctx.answers.map((a) => `- ${a}`).join("\n")}\n\nTiếp tục task.`;

/** Sprint 12: xin token đẩy nhánh, đẩy, báo Lõi mở/cập nhật PR. */
export async function pushAndOpenPr(core: CoreClient, ctx: RunContext, worktree: string, log: (l: string) => void): Promise<string | null> {
  const t = await core.gitToken(ctx.run.id);
  if (!t) throw new Error("Lõi không cấp token đẩy nhánh");
  const sha = await pushBranch(worktree, t.pushUrl, t.branch, t.token);
  log(`Đã đẩy ${t.branch} (${sha.slice(0, 7)})`);
  const r = await core.pushed(ctx.run.id, sha);
  const url = (r as any)?.pr?.url ?? null;
  if (url) log(`PR: ${url}`);
  return url;
}

export async function executeRun(ctx: RunContext, d: RunnerDeps): Promise<"done" | "question" | "error" | "cancelled" | "released"> {
  const id = ctx.run.id;
  const events = new EventBuffer((batch) => d.core.events(id, batch));
  const say = (type: string, message: string, data?: unknown) => {
    d.log(message);
    events.push(type, message, data);
    if (type !== "log") d.onEvent?.({ kind: "log", at: Date.now(), level: type, text: message });
  };

  const remote = await remoteFor(d.workspaceRoot, ctx.run.repo.full_name);
  if (!remote) {
    await d.core.release(id, `Thư mục đang mở không phải kho ${ctx.run.repo.full_name}`);
    d.log(`Bỏ qua: mở kho ${ctx.run.repo.full_name} trong VS Code để chạy task này.`);
    return "released";
  }

  const resumable = !!ctx.resumeSessionId && ctx.answers.length > 0 && fs.existsSync(worktreePath(d.workspaceRoot, id));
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
  const stop = () => { cancelled = true; abort.abort(); };
  if (d.signal?.aborted) stop();
  d.signal?.addEventListener("abort", stop, { once: true });
  let finished = false;
  const beat = setInterval(() => {
    d.core.heartbeat(id).then((s) => {
      if (s?.status === "CANCELLED") { cancelled = true; abort.abort(); }
    }).catch(() => undefined);
  }, 30_000);
  const timeout = setTimeout(() => abort.abort(), ctx.limits.timeoutMin * 60_000);

  try {
    const local = d.engine === "claude-code";
    const token = local ? null : await d.token();
    if (!local && !token) throw new Error("Phiên thiết bị đã hết, hãy đăng nhập lại");
    let started = false;
    const common = {
      cwd: worktree, prompt: resumable ? resumePrompt(ctx) : buildPrompt(ctx), systemAppend: SYSTEM_APPEND, model: d.model,
      maxTurns: ctx.limits.maxTurns, maxBudgetUsd: ctx.limits.maxBudgetUsd, abort,
      resume: resumable ? ctx.resumeSessionId! : undefined,
      onSession: (sessionId: string) => { if (!started) { started = true; void d.core.start(id, sessionId); } },
      onLog: (l: string) => say("log", l),
      onDenied: (tool: string, reason: string) => events.push("denied", `${tool}: ${reason}`),
      onEvent: d.onEvent,
    };
    if (local) say("info", "Chạy bằng Claude Code trên máy này (tài khoản Claude của bạn, không tính vào hạn mức ForgeAI)");
    const result = local
      ? await runClaudeCli({ ...common, bin: d.claudeBin })
      : await runAgent({ ...common, gateway: { baseUrl: d.gatewayBaseUrl, token: token! } });
    if (!started) await d.core.start(id, result.sessionId);
    if (cancelled) { say("warning", d.signal?.aborted ? "Đã dừng từ VS Code" : "Đã huỷ từ ForgeAI"); return "cancelled"; }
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
    finished = true;
    await pushAndOpenPr(d.core, ctx, worktree, (l) => { d.log(l); d.onEvent?.({ kind: "log", at: Date.now(), level: "pr", text: l }); });
    await removeWorktree(d.workspaceRoot, worktree);
    return "done";
  } catch (e) {
    await events.flush();
    if (cancelled) return "cancelled";
    await d.core.fail(id, finished ? `Không đẩy được nhánh / mở PR: ${(e as Error).message}` : (e as Error).message).catch(() => undefined);
    return "error";
  } finally {
    clearInterval(beat);
    clearTimeout(timeout);
    d.signal?.removeEventListener("abort", stop);
    await events.flush();
    // giữ worktree khi cần người xem lại (lỗi/hỏi); xong thì dọn sau khi đã đẩy nhánh (sprint 12)
    if (cancelled) await removeWorktree(d.workspaceRoot, worktree);
  }
}
