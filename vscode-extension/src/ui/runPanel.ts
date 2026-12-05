import * as vscode from "vscode";
import type { RunAction, RunView } from "../core";
import { renderMarkdown } from "../markdown";
import { ACTIVE_STATUSES, App, errorText } from "./app";
import { isMessage, str, webviewHtml } from "./html";

/**
 * Khung theo dõi một lượt chạy AI (như Claude Code): trạng thái, chi phí, test, PR/CI; luồng trực tiếp (agent nghĩ gì,
 * công cụ nào, diff từng lần sửa) khi lượt chạy đang chạy trên máy này; dòng thời gian từ Lõi cho mọi lượt chạy.
 * Điều khiển: Dừng, Huỷ, Trả lời câu hỏi, Chạy lại, Yêu cầu sửa tiếp, Chạy ngay trên máy này, Xem thay đổi.
 * Lượt chạy chưa kết thúc được hỏi lại Lõi mỗi 2,5 giây khi khung đang hiện.
 */
export class RunPanels {
  private panels = new Map<string, RunPanel>();
  constructor(private app: App) {
    app.live.onEvent((runId, e) => this.panels.get(runId)?.liveEvent(e));
    app.live.onChange((runId) => void this.panels.get(runId)?.load());
  }

  open(runId: string, preserveFocus = false): void {
    const existing = this.panels.get(runId);
    if (existing) { existing.reveal(preserveFocus); return; }
    this.panels.set(runId, new RunPanel(this.app, runId, preserveFocus, () => this.panels.delete(runId)));
  }
}

class RunPanel {
  private panel: vscode.WebviewPanel;
  private run: RunView | null = null;
  private timer: NodeJS.Timeout | null = null;
  private busy: string | null = null;
  private lastStatus: string | null = null;
  /** thông báo sau thao tác giữ 8 giây (khung tự tải lại mỗi 2,5 giây khi lượt chạy chưa xong) */
  private notice: { kind: "ok" | "error"; text: string; until: number } | null = null;
  /** luồng trực tiếp đã gửi đủ cho webview chưa (sau đó chỉ gửi từng sự kiện mới, không gửi lại cả luồng mỗi lần tải) */
  private liveSent = false;

  constructor(private app: App, private runId: string, preserveFocus: boolean, onDispose: () => void) {
    this.panel = vscode.window.createWebviewPanel("forgeai.run", "ForgeAI: lượt chạy", { viewColumn: vscode.ViewColumn.Active, preserveFocus }, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(app.extensionUri, "media")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(app.extensionUri, "media", "forgeai.svg");
    this.panel.webview.html = webviewHtml(this.panel.webview, app.extensionUri, "run.js", "Lượt chạy");
    this.panel.webview.onDidReceiveMessage((m) => void this.onMessage(m));
    this.panel.onDidChangeViewState(() => this.schedule());
    this.panel.onDidDispose(() => { if (this.timer) clearTimeout(this.timer); onDispose(); });
  }

  reveal(preserveFocus = false): void { this.panel.reveal(undefined, preserveFocus); }

  private active(): boolean {
    return !!this.app.live.get(this.runId)?.running || (!!this.run && ACTIVE_STATUSES.includes(this.run.status));
  }

  private schedule(): void {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (this.panel.visible && this.active()) this.timer = setTimeout(() => void this.load(), 2500);
  }

  async load(notice?: { kind: "ok" | "error"; text: string }): Promise<void> {
    try {
      this.run = await this.app.core.run(this.runId);
      if (this.run) {
        this.panel.title = `AI ${this.run.task.key ?? ""} · ${this.run.status}`.trim();
        if (this.lastStatus && this.lastStatus !== this.run.status) this.app.runChanged();
        this.lastStatus = this.run.status;
      }
      this.post(notice);
    } catch (e) {
      void this.panel.webview.postMessage({ type: "error", message: errorText(e) });
      if (notice) this.post(notice);
    } finally {
      this.schedule();
    }
  }

  liveEvent(e: unknown): void {
    if (this.liveSent) void this.panel.webview.postMessage({ type: "live", event: e }); // chưa gửi đủ thì lần post() tới mang cả luồng
  }

  private post(fresh?: { kind: "ok" | "error"; text: string }): void {
    const r = this.run;
    if (!r) return;
    if (fresh) this.notice = { ...fresh, until: Date.now() + 8000 };
    const notice = this.notice && this.notice.until > Date.now() ? { kind: this.notice.kind, text: this.notice.text } : null;
    const live = this.app.live.get(this.runId);
    void this.panel.webview.postMessage({
      type: "state", busy: this.busy, notice,
      run: { ...r, summaryHtml: r.result?.summary ? renderMarkdown(r.result.summary) : "" },
      live: live ? { running: live.running, events: this.liveSent ? null : live.events } : null,
      otherRunning: !!this.app.live.running() && !live?.running,
      hasFolder: !!vscode.workspace.workspaceFolders?.length,
    });
    if (live) this.liveSent = true;
  }

  private async act(name: string, fn: () => Promise<string | void>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = name;
    this.post();
    let notice: { kind: "ok" | "error"; text: string } | undefined;
    let ok = true;
    try {
      const text = await fn();
      if (text) notice = { kind: "ok", text };
    } catch (e) {
      ok = false;
      notice = { kind: "error", text: errorText(e) };
    } finally {
      this.busy = null;
    }
    await this.load(notice);
    this.app.runChanged();
    return ok;
  }

  private action(action: RunAction, text: string | undefined, done: string, runNow: boolean): Promise<void> {
    return this.act(action, async () => {
      const r = await this.app.core.runAction(this.runId, action, text);
      if (action === "follow-up" && r?.id && r.id !== this.runId) this.app.openRun(r.id);
      return done;
    }).then(async (ok) => { if (ok && runNow) await this.app.runNext(); });
  }

  private async onMessage(m: unknown): Promise<void> {
    if (!isMessage(m)) return;
    const runNow = m.runNow === true;
    switch (m.type) {
      case "ready": this.liveSent = false; return this.load();
      case "refresh": return this.load();
      case "openLink": return this.app.openExternal(str(m.url, 2000));
      case "openTask": if (this.run) this.app.openTask(this.run.projectId, this.run.task.work_issue_id); return;
      case "showDiff": if (this.run) await this.app.showDiff(this.run, typeof m.file === "string" ? str(m.file, 500) : undefined); return;
      case "runNow": return this.app.runNext();
      case "stop": {
        // dừng ngay trên máy (nếu đang chạy ở đây) rồi báo Lõi huỷ để thiết bị khác cũng dừng ở nhịp tim kế tiếp
        const local = this.app.live.stop(this.runId);
        await this.act("stop", async () => {
          await this.app.core.runAction(this.runId, "cancel").catch((e) => { if (!local) throw e; });
          return local ? "Đã dừng agent trên máy này." : "Đã yêu cầu dừng; thiết bị đang chạy sẽ dừng trong vòng 30 giây.";
        });
        return;
      }
      case "cancel": return this.action("cancel", undefined, "Đã huỷ lượt chạy.", false);
      case "retry": return this.action("retry", undefined, "Đã xếp hàng chạy lại.", runNow);
      case "answer": {
        const text = str(m.text, 4000).trim();
        if (text) return this.action("answer", text, "Đã gửi câu trả lời, lượt chạy xếp hàng chạy tiếp.", runNow);
        return;
      }
      case "followUp": {
        const text = str(m.text, 20000).trim();
        if (text) return this.action("follow-up", text, "Đã tạo lượt chạy sửa tiếp trên cùng nhánh/PR.", runNow);
        return;
      }
    }
  }
}
