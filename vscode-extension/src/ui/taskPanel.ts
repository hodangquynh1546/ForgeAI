import * as vscode from "vscode";
import type { TaskDetail } from "../core";
import { renderMarkdown } from "../markdown";
import { STATUS_LABELS } from "../myTasks";
import { ACTIVE_STATUSES, App, errorText } from "./app";
import { isId, isMessage, str, webviewHtml } from "./html";

/**
 * Khung chi tiết task (tab trong vùng soạn thảo, mỗi task một tab): mô tả, tiêu chí, việc con, use case, yêu cầu đổi,
 * đổi trạng thái, bình luận, giao cho AI (hướng dẫn thêm + ngân sách), lịch sử lượt chạy.
 * Markdown được dựng ở đây (`renderMarkdown`, escape trước) rồi mới gửi sang webview.
 */
export class TaskPanels {
  private panels = new Map<string, TaskPanel>();
  constructor(private app: App) {}

  open(projectId: string, issueId: string, focus?: "ai"): void {
    const key = `${projectId}:${issueId}`;
    const existing = this.panels.get(key);
    if (existing) { existing.reveal(focus); return; }
    const panel = new TaskPanel(this.app, projectId, issueId, focus, () => this.panels.delete(key));
    this.panels.set(key, panel);
  }

  /** Lượt chạy đổi trạng thái → tải lại khung task tương ứng (nếu đang mở). */
  refreshAll(): void {
    for (const p of Array.from(this.panels.values())) void p.load();
  }
}

class TaskPanel {
  private panel: vscode.WebviewPanel;
  private detail: TaskDetail | null = null;
  private busy: string | null = null;

  constructor(private app: App, private projectId: string, private issueId: string, private focus: "ai" | undefined, onDispose: () => void) {
    this.panel = vscode.window.createWebviewPanel("forgeai.task", "ForgeAI: task", vscode.ViewColumn.Active, {
      enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [vscode.Uri.joinPath(app.extensionUri, "media")],
    });
    this.panel.iconPath = vscode.Uri.joinPath(app.extensionUri, "media", "forgeai.svg");
    this.panel.webview.html = webviewHtml(this.panel.webview, app.extensionUri, "task.js", "Task");
    this.panel.webview.onDidReceiveMessage((m) => void this.onMessage(m));
    this.panel.onDidDispose(onDispose);
  }

  reveal(focus?: "ai"): void {
    this.panel.reveal();
    if (focus) void this.panel.webview.postMessage({ type: "focus", target: focus });
  }

  async load(notice?: { kind: "ok" | "error"; text: string }): Promise<void> {
    try {
      this.detail = await this.app.core.taskDetail(this.issueId, this.projectId);
      if (this.detail) this.panel.title = `${this.detail.key} ${this.detail.title}`.slice(0, 60);
      this.post(notice);
    } catch (e) {
      void this.panel.webview.postMessage({ type: "error", message: errorText(e) });
      if (notice) this.post(notice);
    }
  }

  private post(notice?: { kind: "ok" | "error"; text: string }): void {
    const d = this.detail;
    if (!d) return;
    void this.panel.webview.postMessage({
      type: "state",
      busy: this.busy,
      notice: notice ?? null,
      statuses: Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
      task: {
        ...d,
        descriptionHtml: d.description ? renderMarkdown(d.description) : "",
        acceptanceHtml: d.acceptanceCriteria ? renderMarkdown(d.acceptanceCriteria) : "",
        comments: d.comments.map((c) => ({ ...c, html: renderMarkdown(c.body) })),
        activeRun: d.runs.find((r) => ACTIVE_STATUSES.includes(r.status)) ?? null,
      },
      engine: vscode.workspace.getConfiguration("forgeai").get<string>("engine") === "claude-code" ? "claude-code" : "gateway",
    });
  }

  /** Thao tác ghi: khoá nút trong lúc chờ, báo kết quả, tải lại. */
  private async act(name: string, fn: () => Promise<string | void>): Promise<void> {
    if (this.busy) return;
    this.busy = name;
    this.post();
    let notice: { kind: "ok" | "error"; text: string } | undefined;
    try {
      const text = await fn();
      if (text) notice = { kind: "ok", text };
    } catch (e) {
      notice = { kind: "error", text: errorText(e) };
    } finally {
      this.busy = null;
    }
    await this.load(notice);
    this.app.refreshSidebar();
  }

  private async onMessage(m: unknown): Promise<void> {
    if (!isMessage(m)) return;
    const d = this.detail;
    switch (m.type) {
      case "ready":
        await this.load();
        if (this.focus) void this.panel.webview.postMessage({ type: "focus", target: this.focus });
        return;
      case "refresh": return this.load();
      case "openLink": return this.app.openExternal(str(m.url, 2000));
      case "openRun": if (isId(m.runId)) this.app.openRun(m.runId); return;
      case "openTask": if (isId(m.issueId)) this.app.openTask(this.projectId, m.issueId); return;
      case "setStatus": {
        const status = str(m.status, 20);
        if (!d || !STATUS_LABELS[status] || status === d.status) return;
        return this.act("status", async () => { await this.app.core.setTaskStatus(d.id, status); return `Đã chuyển sang "${STATUS_LABELS[status]}"`; });
      }
      case "comment": {
        const body = str(m.body, 5000).trim();
        if (!d || !body) return;
        return this.act("comment", async () => { await this.app.core.addComment(d.id, this.projectId, body); });
      }
      case "runAi": {
        if (!d) return;
        const instructions = str(m.instructions, 20000).trim();
        const budget = Number(m.budgetUsd);
        const runNow = m.runNow === true;
        let runId: string | null = null;
        await this.act("ai", async () => {
          const run = await this.app.core.runTask(d.id, this.projectId, instructions || undefined, Number.isFinite(budget) && budget > 0 ? budget : null);
          runId = run?.id ?? null;
          return runNow ? "Đã giao cho AI, đang nhận việc trên máy này…" : "Đã giao cho AI. Lượt chạy chờ một thiết bị nhận việc.";
        });
        if (runId) {
          this.app.openRun(runId);
          if (runNow) await this.app.runNext();
        }
        return;
      }
    }
  }
}
