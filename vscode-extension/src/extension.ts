import * as os from "os";
import * as vscode from "vscode";
import { runAgent } from "./agent";
import { claudeVersion, runClaudeCli } from "./claudeCli";
import { DeviceAuth } from "./auth";
import { CoreClient } from "./core";
import { executeRun } from "./runner";
import { MyTasksProvider, registerMyTasks } from "./myTasksView";

/**
 * ForgeAI Agent cho VS Code.
 * - S9: "Thử agent" (spike) chạy Claude Agent SDK trên thư mục đang mở với giới hạn của `policy.ts`.
 * - S10: đăng nhập thiết bị (mã duyệt trên web, token ngắn hạn trong SecretStorage); agent gọi Claude qua Cổng AI.
 * - S11: nhận lượt chạy từ ForgeAI và thực thi (worktree riêng, giới hạn, test độc lập); tự nhận việc khi bật forgeai.autoRun.
 * - "Việc của tôi" (khung Explorer): việc chưa xong được giao cho tôi; mở trên web, đổi trạng thái, giao cho AI.
 */
let output: vscode.OutputChannel;
let auth: DeviceAuth;
let core: CoreClient;
let busy = false;
let poller: NodeJS.Timeout | null = null;
let myTasks: MyTasksProvider | null = null;

const coreUrl = () => String(vscode.workspace.getConfiguration("forgeai").get<string>("coreUrl") ?? "").replace(/\/$/, "");

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("ForgeAI Agent");
  auth = new DeviceAuth(coreUrl, context.secrets);
  core = new CoreClient(coreUrl, () => auth.accessToken());

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.runNext", () => runNext(true)));
  myTasks = registerMyTasks(context, core, async () => !!(await auth.current()), () => runNext(true));
  const schedule = () => {
    if (poller) { clearInterval(poller); poller = null; }
    if (vscode.workspace.getConfiguration("forgeai").get<boolean>("autoRun")) poller = setInterval(() => void runNext(false), 60_000);
  };
  schedule();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration("forgeai.autoRun")) schedule(); }));
  context.subscriptions.push({ dispose: () => { if (poller) clearInterval(poller); } });
  context.subscriptions.push(output);

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.signIn", async () => {
    try {
      const start = await auth.startSignIn(`VS Code – ${os.hostname()}`, `${process.platform} ${os.release()}`);
      const open = "Mở trang duyệt";
      void vscode.window.showInformationMessage(`Mã đăng nhập ForgeAI: ${start.userCode}`, open).then((c) => {
        if (c === open) void vscode.env.openExternal(vscode.Uri.parse(start.verificationUriComplete));
      });
      void vscode.env.openExternal(vscode.Uri.parse(start.verificationUriComplete));
      await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Chờ duyệt mã ${start.userCode} trên web…`, cancellable: true }, async (_p, cancel) => {
        await auth.waitForApproval(start.deviceCode, start.interval, start.expiresIn, () => cancel.isCancellationRequested);
      });
      vscode.window.showInformationMessage("Đã đăng nhập ForgeAI.");
      void myTasks?.refresh();
    } catch (e) {
      vscode.window.showErrorMessage(`Đăng nhập ForgeAI không thành công: ${(e as Error).message}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.signOut", async () => {
    await auth.signOut();
    void myTasks?.refresh();
    vscode.window.showInformationMessage("Đã đăng xuất ForgeAI trên máy này (thu hồi hẳn thiết bị ở trang Thiết bị trên web).");
  }));

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.trialAgent", async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    if (!folder) return void vscode.window.showWarningMessage("Mở một thư mục dự án trước.");
    const prompt = await vscode.window.showInputBox({
      title: "ForgeAI: Thử agent",
      prompt: "Việc cần làm (agent chỉ làm trong thư mục đang mở, không push)",
      placeHolder: "Ví dụ: đọc dự án rồi chạy test, tóm tắt kết quả",
    });
    if (!prompt) return;

    const cfg = vscode.workspace.getConfiguration("forgeai");
    const local = engine() === "claude-code";
    if (local && !(await ensureClaudeCode())) return;
    const token = local ? null : await auth.accessToken().catch(() => null);
    const gateway = token ? { baseUrl: `${coreUrl()}/api/ai/proxy`, token } : null;
    if (!local && !gateway && !process.env.ANTHROPIC_API_KEY) {
      const signIn = "Đăng nhập";
      const c = await vscode.window.showWarningMessage("Chưa đăng nhập ForgeAI.", signIn);
      if (c === signIn) void vscode.commands.executeCommand("forgeai.signIn");
      return;
    }

    const abort = new AbortController();
    output.show(true);
    output.appendLine(`=== ${new Date().toLocaleString("vi-VN")} · ${folder.uri.fsPath}`);
    output.appendLine(local ? "Claude Code trên máy này (tài khoản Claude của bạn)" : gateway ? `Qua Cổng AI: ${gateway.baseUrl}` : "Bản thử: dùng ANTHROPIC_API_KEY cục bộ");

    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "ForgeAI agent đang chạy…", cancellable: true }, async (_p, cancel) => {
      cancel.onCancellationRequested(() => abort.abort());
      try {
        const opts = { cwd: folder.uri.fsPath, prompt, abort, maxTurns: cfg.get<number>("maxTurns"), maxBudgetUsd: cfg.get<number>("maxBudgetUsd"), onLog: (l: string) => output.appendLine(l) };
        const r = local
          ? await runClaudeCli({ ...opts, bin: claudeBin(), model: cfg.get<string>("claudeCodeModel") || undefined })
          : await runAgent({ ...opts, gateway, model: cfg.get<string>("model") });
        output.appendLine(`=== ${r.ok ? "Xong" : `Dừng (${r.subtype})`} · ${r.turns} lượt · $${r.costUsd.toFixed(4)} · bị chặn ${r.denied.length}`);
        if (r.text) output.appendLine(r.text);
        vscode.window.showInformationMessage(r.ok ? "ForgeAI agent đã xong." : `ForgeAI agent dừng: ${r.subtype}`);
      } catch (e) {
        output.appendLine(`Lỗi: ${(e as Error).message}`);
        vscode.window.showErrorMessage(`ForgeAI agent lỗi: ${(e as Error).message}`);
      }
    });
  }));
}

const engine = () => (vscode.workspace.getConfiguration("forgeai").get<string>("engine") === "claude-code" ? "claude-code" : "gateway") as "gateway" | "claude-code";
const claudeBin = () => vscode.workspace.getConfiguration("forgeai").get<string>("claudePath") || "claude";

/** Engine Claude Code: lệnh `claude` phải có trên máy (người dùng tự đăng nhập Pro/Max bằng /login). */
async function ensureClaudeCode(): Promise<boolean> {
  const v = await claudeVersion(claudeBin());
  if (v) { output.appendLine(`Claude Code: ${v}`); return true; }
  const open = "Hướng dẫn";
  const c = await vscode.window.showErrorMessage("Chưa tìm thấy Claude Code (lệnh `claude`). Cài: npm i -g @anthropic-ai/claude-code, rồi chạy `claude` và /login bằng tài khoản Claude Pro/Max. Hoặc đặt forgeai.claudePath.", open);
  if (c === open) void vscode.env.openExternal(vscode.Uri.parse("https://docs.claude.com/en/docs/claude-code/setup"));
  return false;
}

/** Nhận một lượt chạy (nếu có) và thực thi. `manual`: báo cả khi không có việc. */
async function runNext(manual: boolean): Promise<void> {
  if (busy) { if (manual) vscode.window.showInformationMessage("Agent đang chạy một task."); return; }
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) { if (manual) vscode.window.showWarningMessage("Mở thư mục kho mã của dự án trước."); return; }
  if (!(await auth.current())) { if (manual) void vscode.commands.executeCommand("forgeai.signIn"); return; }
  busy = true;
  try {
    if (engine() === "claude-code" && !(await ensureClaudeCode())) return;
    const ctx = await core.claim();
    if (!ctx) { if (manual) vscode.window.showInformationMessage("Không có task nào đang chờ agent của bạn."); return; }
    const cfg = vscode.workspace.getConfiguration("forgeai");
    output.show(true);
    output.appendLine(`=== ${new Date().toLocaleString("vi-VN")} · ${ctx.run.task.key ?? ""} ${ctx.run.task.title} (lượt ${ctx.run.id})`);
    const outcome = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `ForgeAI: ${ctx.run.task.key ?? "task"} đang chạy…` }, () => executeRun(ctx, {
      core, gatewayBaseUrl: `${coreUrl()}/api/ai/proxy`, token: () => auth.accessToken(), workspaceRoot: folder.uri.fsPath,
      engine: engine(), claudeBin: claudeBin(),
      model: engine() === "claude-code" ? cfg.get<string>("claudeCodeModel") || undefined : cfg.get<string>("model"), testCommand: cfg.get<string>("testCommand") || null,
      author: { name: cfg.get<string>("commitName") || "ForgeAI Agent", email: cfg.get<string>("commitEmail") || "agent@forgeai.local" },
      log: (l) => output.appendLine(l),
    }));
    const text: Record<string, string> = { done: "xong, đang mở PR", question: "cần bạn trả lời trên ForgeAI", error: "lỗi (xem ForgeAI)", cancelled: "đã huỷ", released: "trả lại (sai kho)" };
    vscode.window.showInformationMessage(`ForgeAI ${ctx.run.task.key ?? ""}: ${text[outcome]}`);
    void myTasks?.refresh();
  } catch (e) {
    if (manual) vscode.window.showErrorMessage(`ForgeAI: ${(e as Error).message}`);
    output.appendLine(`Lỗi: ${(e as Error).message}`);
  } finally {
    busy = false;
  }
}

export function deactivate(): void {
  // không giữ tài nguyên nào ngoài các subscription
}
