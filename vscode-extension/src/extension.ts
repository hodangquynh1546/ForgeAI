import * as os from "os";
import * as vscode from "vscode";
import { runAgent } from "./agent";
import { claudeVersion, runClaudeCli } from "./claudeCli";
import { DeviceAuth } from "./auth";
import { CoreClient, RunView } from "./core";
import { branchDiff, remoteFor } from "./git";
import { executeRun } from "./runner";
import { App } from "./ui/app";
import { LiveRuns } from "./ui/live";
import { RunPanels } from "./ui/runPanel";
import { SidebarProvider } from "./ui/sidebar";
import { TaskPanels } from "./ui/taskPanel";

/**
 * ForgeAI Agent cho VS Code.
 * - S9: "Thử agent" (spike) chạy Claude Agent SDK trên thư mục đang mở với giới hạn của `policy.ts`.
 * - S10: đăng nhập thiết bị (mã duyệt trên web, token ngắn hạn trong SecretStorage); agent gọi Claude qua Cổng AI.
 * - S11: nhận lượt chạy từ ForgeAI và thực thi (worktree riêng, giới hạn, test độc lập); tự nhận việc khi bật forgeai.autoRun.
 * - Khung ForgeAI (biểu tượng riêng trên Activity Bar, `ui/`): thanh bên "Việc của tôi" + lượt chạy, tab chi tiết task
 *   (bình luận, đổi trạng thái, giao cho AI), tab theo dõi lượt chạy (luồng trực tiếp, diff, dừng, trả lời, chạy lại).
 */
let output: vscode.OutputChannel;
let auth: DeviceAuth;
let core: CoreClient;
let busy = false;
let poller: NodeJS.Timeout | null = null;
let app: App;
let sidebar: SidebarProvider;

const coreUrl = () => String(vscode.workspace.getConfiguration("forgeai").get<string>("coreUrl") ?? "").replace(/\/$/, "");

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("ForgeAI Agent");
  auth = new DeviceAuth(coreUrl, context.secrets);
  core = new CoreClient(coreUrl, () => auth.accessToken());

  const live = new LiveRuns();
  let tasks: TaskPanels;
  let runs: RunPanels;
  app = {
    core, live, extensionUri: context.extensionUri,
    signedIn: async () => !!(await auth.current()),
    runNext: () => runNext(true),
    openTask: (projectId, issueId, focus) => tasks.open(projectId, issueId, focus),
    openRun: (runId) => runs.open(runId),
    refreshSidebar: () => void sidebar.refresh(),
    runChanged: () => { void sidebar.refresh(); tasks.refreshAll(); },
    showDiff,
    openExternal: (url) => { if (/^https?:\/\//i.test(url)) void vscode.env.openExternal(vscode.Uri.parse(url)); },
  };
  tasks = new TaskPanels(app);
  runs = new RunPanels(app);
  sidebar = new SidebarProvider(app);
  context.subscriptions.push(vscode.window.registerWebviewViewProvider(SidebarProvider.viewId, sidebar, { webviewOptions: { retainContextWhenHidden: true } }));

  context.subscriptions.push(
    vscode.commands.registerCommand("forgeai.runNext", () => runNext(true)),
    vscode.commands.registerCommand("forgeai.refresh", () => sidebar.refresh()),
    vscode.commands.registerCommand("forgeai.openRun", async () => {
      const list = await core.myRuns(20).catch((e) => { void vscode.window.showErrorMessage(`ForgeAI: ${(e as Error).message}`); return null; });
      if (!list?.length) return void (list && vscode.window.showInformationMessage("Chưa có lượt chạy AI nào."));
      const pick = await vscode.window.showQuickPick(list.map((r) => ({ label: `${r.task.key ?? ""} ${r.task.title}`.trim(), description: r.status, detail: new Date(r.createdAt).toLocaleString("vi-VN"), id: r.id })), { title: "Mở lượt chạy AI" });
      if (pick) runs.open(pick.id);
    }),
  );
  const schedule = () => {
    if (poller) { clearInterval(poller); poller = null; }
    if (vscode.workspace.getConfiguration("forgeai").get<boolean>("autoRun")) poller = setInterval(() => void runNext(false), 60_000);
  };
  schedule();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration("forgeai.autoRun")) schedule();
    if (e.affectsConfiguration("forgeai")) void sidebar.refresh();
  }));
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
      void sidebar.refresh();
    } catch (e) {
      vscode.window.showErrorMessage(`Đăng nhập ForgeAI không thành công: ${(e as Error).message}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.signOut", async () => {
    await auth.signOut();
    void sidebar.refresh();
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

/** "Xem thay đổi": diff nhánh của lượt chạy so với nhánh gốc, mở thành tài liệu diff (chỉ đọc). */
async function showDiff(run: RunView, file?: string): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) return void vscode.window.showWarningMessage("Mở thư mục kho mã của dự án để xem thay đổi.");
  try {
    const remote = await remoteFor(folder.uri.fsPath, run.repo.full_name);
    if (!remote) return void vscode.window.showWarningMessage(`Thư mục đang mở không phải kho ${run.repo.full_name}.`);
    const text = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: "ForgeAI: đang lấy thay đổi…" },
      () => branchDiff(folder.uri.fsPath, remote, run.repo.base_branch, run.branch, file));
    const doc = await vscode.workspace.openTextDocument({ language: "diff", content: text || "(không có thay đổi)" });
    await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
  } catch (e) {
    void vscode.window.showErrorMessage(`ForgeAI: không lấy được thay đổi: ${(e as Error).message}`);
  }
}

/** Nhận một lượt chạy (nếu có) và thực thi, mở khung theo dõi trực tiếp. `manual`: báo cả khi không có việc. */
async function runNext(manual: boolean): Promise<void> {
  if (busy) { if (manual) vscode.window.showInformationMessage("Agent đang chạy một task (xem trong khung ForgeAI)."); return; }
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) { if (manual) vscode.window.showWarningMessage("Mở thư mục kho mã của dự án trước."); return; }
  if (!(await auth.current())) { if (manual) void vscode.commands.executeCommand("forgeai.signIn"); return; }
  busy = true;
  let runId: string | null = null;
  try {
    if (engine() === "claude-code" && !(await ensureClaudeCode())) return;
    const ctx = await core.claim();
    if (!ctx) { if (manual) vscode.window.showInformationMessage("Không có task nào đang chờ agent của bạn."); return; }
    runId = ctx.run.id;
    const liveRun = app.live.begin(runId, ctx.run.task.key, ctx.run.task.title);
    app.openRun(runId);
    void sidebar.refresh();
    const cfg = vscode.workspace.getConfiguration("forgeai");
    output.appendLine(`=== ${new Date().toLocaleString("vi-VN")} · ${ctx.run.task.key ?? ""} ${ctx.run.task.title} (lượt ${ctx.run.id})`);
    const id = runId;
    const outcome = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: `ForgeAI: ${ctx.run.task.key ?? "task"} đang chạy…` }, () => executeRun(ctx, {
      core, gatewayBaseUrl: `${coreUrl()}/api/ai/proxy`, token: () => auth.accessToken(), workspaceRoot: folder.uri.fsPath,
      engine: engine(), claudeBin: claudeBin(),
      model: engine() === "claude-code" ? cfg.get<string>("claudeCodeModel") || undefined : cfg.get<string>("model"), testCommand: cfg.get<string>("testCommand") || null,
      author: { name: cfg.get<string>("commitName") || "ForgeAI Agent", email: cfg.get<string>("commitEmail") || "agent@forgeai.local" },
      log: (l) => output.appendLine(l),
      onEvent: (e) => app.live.push(id, e),
      signal: liveRun.abort.signal,
    }));
    const text: Record<string, string> = { done: "xong, đã mở PR", question: "agent cần bạn trả lời", error: "lỗi", cancelled: "đã dừng", released: "trả lại (sai kho)" };
    const open = "Xem lượt chạy";
    void vscode.window.showInformationMessage(`ForgeAI ${ctx.run.task.key ?? ""}: ${text[outcome]}`, open).then((c) => { if (c === open) app.openRun(id); });
  } catch (e) {
    if (manual) vscode.window.showErrorMessage(`ForgeAI: ${(e as Error).message}`);
    output.appendLine(`Lỗi: ${(e as Error).message}`);
  } finally {
    busy = false;
    if (runId) app.live.end(runId);
    app.runChanged();
  }
}

export function deactivate(): void {
  // không giữ tài nguyên nào ngoài các subscription
}
