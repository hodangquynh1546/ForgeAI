import * as vscode from "vscode";
import { runAgent } from "./agent";

/**
 * ForgeAI Agent cho VS Code. Sprint 9: lệnh "Thử agent" (spike) chạy Claude Agent SDK trên thư mục đang mở với
 * giới hạn workspace/lệnh của `policy.ts`. Các sprint sau thêm: đăng nhập thiết bị, nhận task, chạy theo AI Run, đẩy
 * nhánh, mở PR.
 */
let output: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext): void {
  output = vscode.window.createOutputChannel("ForgeAI Agent");
  context.subscriptions.push(output);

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
    const token = await context.secrets.get("forgeai.deviceToken");
    const gateway = token ? { baseUrl: `${cfg.get<string>("coreUrl")}/api/ai/proxy`, token } : null;
    if (!gateway && !process.env.ANTHROPIC_API_KEY) {
      return void vscode.window.showWarningMessage("Chưa đăng nhập ForgeAI (token thiết bị). Bản thử cần ANTHROPIC_API_KEY trong môi trường của VS Code.");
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
