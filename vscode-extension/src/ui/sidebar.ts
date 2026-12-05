import * as vscode from "vscode";
import type { MyProjectTasks, RunView } from "../core";
import { App, errorText } from "./app";
import { isId, isMessage, str, webviewHtml } from "./html";

/**
 * Thanh bên ForgeAI (biểu tượng riêng trên Activity Bar): việc của tôi dạng thẻ có lọc, lượt chạy đang chạy trên máy,
 * lượt chạy gần đây. Tải lại khi hiện ra, mỗi 2 phút khi đang hiện, và sau mỗi thao tác.
 */
export class SidebarProvider implements vscode.WebviewViewProvider {
  static readonly viewId = "forgeai.sidebar";
  private view: vscode.WebviewView | null = null;
  private timer: NodeJS.Timeout | null = null;
  private loading: Promise<void> | null = null;
  private state: { signedIn: boolean; projects: MyProjectTasks[] | null; runs: RunView[]; error: string | null; loadedAt: number | null } =
    { signedIn: false, projects: null, runs: [], error: null, loadedAt: null };

  constructor(private app: App) {
    app.live.onChange(() => this.post());
    // việc agent đang làm: cập nhật thẻ "đang chạy" tối đa mỗi giây
    let pending: NodeJS.Timeout | null = null;
    app.live.onEvent(() => { pending ??= setTimeout(() => { pending = null; this.post(); }, 1000); });
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [vscode.Uri.joinPath(this.app.extensionUri, "media")] };
    view.webview.html = webviewHtml(view.webview, this.app.extensionUri, "sidebar.js", "ForgeAI");
    view.webview.onDidReceiveMessage((m) => void this.onMessage(m));
    const watch = () => {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      if (view.visible) { void this.refresh(); this.timer = setInterval(() => void this.refresh(), 120_000); }
    };
    view.onDidChangeVisibility(watch);
    view.onDidDispose(() => { if (this.timer) clearInterval(this.timer); this.view = null; });
    watch();
  }

  refresh(): Promise<void> {
    this.loading ??= (async () => {
      this.post(true);
      try {
        this.state.signedIn = await this.app.signedIn();
        if (this.state.signedIn) {
          const [projects, runs] = await Promise.all([this.app.core.myTasks(), this.app.core.myRuns(15).catch(() => null)]);
          this.state.projects = projects ?? [];
          this.state.runs = runs ?? [];
          this.state.error = null;
          this.state.loadedAt = Date.now();
        }
      } catch (e) {
        this.state.error = errorText(e);
      } finally {
        this.loading = null;
        this.post();
      }
    })();
    return this.loading;
  }

  private post(loading = false): void {
    const live = this.app.live.running();
    const cfg = vscode.workspace.getConfiguration("forgeai");
    void this.view?.webview.postMessage({
      type: "state", loading,
      ...this.state,
      live: live ? { runId: live.runId, taskKey: live.taskKey, title: live.title, last: live.events.length ? live.events[live.events.length - 1] : null } : null,
      engine: cfg.get<string>("engine") === "claude-code" ? "claude-code" : "gateway",
      folder: vscode.workspace.workspaceFolders?.[0]?.name ?? null,
    });
  }

  private async onMessage(m: unknown): Promise<void> {
    if (!isMessage(m)) return;
    switch (m.type) {
      case "ready": this.post(); if (!this.state.loadedAt) void this.refresh(); return;
      case "refresh": return this.refresh();
      case "signIn": return void vscode.commands.executeCommand("forgeai.signIn");
      case "signOut": return void vscode.commands.executeCommand("forgeai.signOut");
      case "runNext": return this.app.runNext();
      case "settings": return void vscode.commands.executeCommand("workbench.action.openSettings", "forgeai");
      case "openTask": if (isId(m.projectId) && isId(m.issueId)) this.app.openTask(m.projectId, m.issueId, m.focus === "ai" ? "ai" : undefined); return;
      case "openRun": if (isId(m.runId)) this.app.openRun(m.runId); return;
      case "openLink": return this.app.openExternal(str(m.url, 2000));
    }
  }
}
