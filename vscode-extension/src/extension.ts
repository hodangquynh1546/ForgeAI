import * as os from "os";
import * as vscode from "vscode";
import { runAgent } from "./agent";
import { DeviceAuth } from "./auth";

/**
 * ForgeAI Agent cho VS Code.
 * - S9: "Thử agent" (spike) chạy Claude Agent SDK trên thư mục đang mở với giới hạn của `policy.ts`.
 * - S10: đăng nhập thiết bị (mã duyệt trên web, token ngắn hạn trong SecretStorage); agent gọi Claude qua Cổng AI.
 */
let output: vscode.OutputChannel;
let auth: DeviceAuth;

const coreUrl = () => String(vscode.workspace.getConfiguration("forgeai").get<string>("coreUrl") ?? "").replace(/\/$/, "");

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("ForgeAI Agent");
  auth = new DeviceAuth(coreUrl, context.secrets);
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
    } catch (e) {
      vscode.window.showErrorMessage(`Đăng nhập ForgeAI không thành công: ${(e as Error).message}`);
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand("forgeai.signOut", async () => {
    await auth.signOut();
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
    const token = await auth.accessToken().catch(() => null);
    const gateway = token ? { baseUrl: `${coreUrl()}/api/ai/proxy`, token } : null;
    if (!gateway && !process.env.ANTHROPIC_API_KEY) {
      const signIn = "Đăng nhập";
      const c = await vscode.window.showWarningMessage("Chưa đăng nhập ForgeAI.", signIn);
      if (c === signIn) void vscode.commands.executeCommand("forgeai.signIn");
      return;
    }

    const abort = new AbortController();
    output.show(true);
    output.appendLine(`=== ${new Date().toLocaleString("vi-VN")} · ${folder.uri.fsPath}`);
    output.appendLine(gateway ? `Qua Cổng AI: ${gateway.baseUrl}` : "Bản thử: dùng ANTHROPIC_API_KEY cục bộ");

    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "ForgeAI agent đang chạy…", cancellable: true }, async (_p, cancel) => {
      cancel.onCancellationRequested(() => abort.abort());
      try {
        const r = await runAgent({
          cwd: folder.uri.fsPath, prompt, gateway, abort,
          model: cfg.get<string>("model"), maxTurns: cfg.get<number>("maxTurns"), maxBudgetUsd: cfg.get<number>("maxBudgetUsd"),
          onLog: (l) => output.appendLine(l),
        });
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

export function deactivate(): void {
  // không giữ tài nguyên nào ngoài các subscription
}
