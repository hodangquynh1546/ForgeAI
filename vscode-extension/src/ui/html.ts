import * as crypto from "crypto";
import * as vscode from "vscode";

/**
 * Khung HTML chung cho mọi webview của ForgeAI: CSP chặt (chỉ script có nonce, không tải gì từ mạng, ảnh chỉ từ
 * extension/data), CSS theo biến màu của VS Code nên tự theo giao diện sáng/tối.
 */
export function webviewHtml(webview: vscode.Webview, extensionUri: vscode.Uri, script: string, title: string): string {
  const nonce = crypto.randomBytes(16).toString("base64");
  const media = (f: string) => webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", f));
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource}`,
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
    `script-src 'nonce-${nonce}'`,
  ].join("; ");
  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${media("forgeai.css")}">
<title>${title.replace(/[<>&"]/g, "")}</title>
</head>
<body>
<div id="app"><div class="empty">Đang tải…</div></div>
<script nonce="${nonce}" src="${media("common.js")}"></script>
<script nonce="${nonce}" src="${media(script)}"></script>
</body>
</html>`;
}

/** Tin nhắn từ webview: chỉ nhận đối tượng có `type` là chuỗi. */
export function isMessage(m: unknown): m is { type: string; [k: string]: unknown } {
  return !!m && typeof m === "object" && typeof (m as any).type === "string";
}

export const str = (v: unknown, max = 20000): string => (typeof v === "string" ? v.slice(0, max) : "");
export const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
