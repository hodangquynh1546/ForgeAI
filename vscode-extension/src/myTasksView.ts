import * as vscode from "vscode";
import type { CoreClient, MyProjectTasks } from "./core";
import { childNodes, Node, nextStatuses, rootNodes, STATUS_ICONS, STATUS_LABELS, taskDescription, taskTooltip } from "./myTasks";

/** Provider của khung "Việc của tôi": tải từ Lõi, tự làm mới mỗi 2 phút khi khung đang hiện. */
export class MyTasksProvider implements vscode.TreeDataProvider<Node> {
  private changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private projects: MyProjectTasks[] | null = null;
  private error: string | null = null;
  private signedIn = false;
  private loading: Promise<void> | null = null;

  constructor(private core: CoreClient, private isSignedIn: () => Promise<boolean>) {}

  refresh(): Promise<void> {
    this.loading ??= (async () => {
      try {
        this.signedIn = await this.isSignedIn();
        if (this.signedIn) {
          this.projects = (await this.core.myTasks()) ?? [];
          this.error = null;
        }
      } catch (e) {
        this.error = (e as Error).message;
      } finally {
        this.loading = null;
        this.changed.fire();
      }
    })();
    return this.loading;
  }

  getChildren(node?: Node): Node[] {
    return node ? childNodes(node) : rootNodes({ signedIn: this.signedIn, error: this.error, projects: this.projects });
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === "message") {
      const item = new vscode.TreeItem(node.text);
      if (node.command) item.command = { command: node.command, title: node.text };
      return item;
    }
    if (node.kind === "project") {
      const item = new vscode.TreeItem(node.project.projectName, vscode.TreeItemCollapsibleState.Expanded);
      item.description = `${node.project.tasks.length} việc`;
      item.iconPath = new vscode.ThemeIcon("project");
      item.contextValue = "forgeai.project";
      return item;
    }
    const t = node.task;
    const item = new vscode.TreeItem(`${t.key} ${t.title}`);
    item.description = taskDescription(t);
    item.tooltip = taskTooltip(t);
    item.iconPath = new vscode.ThemeIcon(t.requirementChanged ? "warning" : t.blocked ? "error" : STATUS_ICONS[t.status] ?? "circle-outline");
    item.contextValue = "forgeai.task";
    item.command = { command: "forgeai.myTasks.open", title: "Mở trên web", arguments: [node] };
    return item;
  }
}

/** Đăng ký khung và các lệnh của nó. `runNext` = nhận và chạy lượt AI ngay trên máy này. */
export function registerMyTasks(context: vscode.ExtensionContext, core: CoreClient, isSignedIn: () => Promise<boolean>, runNext: () => Promise<void>): MyTasksProvider {
  const provider = new MyTasksProvider(core, isSignedIn);
  const view = vscode.window.createTreeView("forgeai.myTasks", { treeDataProvider: provider, showCollapseAll: true });
  context.subscriptions.push(view);

  let timer: NodeJS.Timeout | null = null;
  const watch = () => {
    if (timer) { clearInterval(timer); timer = null; }
    if (view.visible) {
      void provider.refresh();
      timer = setInterval(() => void provider.refresh(), 120_000);
    }
  };
  context.subscriptions.push(view.onDidChangeVisibility(watch), { dispose: () => { if (timer) clearInterval(timer); } });
  watch();

  const task = (n?: Node) => (n?.kind === "task" ? n : null);
  const fail = (what: string, e: unknown) => vscode.window.showErrorMessage(`ForgeAI: ${what}: ${(e as Error).message}`);

  context.subscriptions.push(
    vscode.commands.registerCommand("forgeai.myTasks.refresh", () => provider.refresh()),
    vscode.commands.registerCommand("forgeai.myTasks.open", (n?: Node) => {
      const t = task(n);
      if (t) void vscode.env.openExternal(vscode.Uri.parse(t.task.webUrl));
    }),
    vscode.commands.registerCommand("forgeai.myTasks.setStatus", async (n?: Node) => {
      const t = task(n);
      if (!t) return;
      const pick = await vscode.window.showQuickPick(
        nextStatuses(t.task.status).map((s) => ({ label: STATUS_LABELS[s], status: s })),
        { title: `${t.task.key}: đổi trạng thái (đang ${STATUS_LABELS[t.task.status] ?? t.task.status})` },
      );
      if (!pick) return;
      try {
        await core.setTaskStatus(t.task.id, pick.status);
        await provider.refresh();
      } catch (e) {
        void fail("không đổi được trạng thái", e);
      }
    }),
    vscode.commands.registerCommand("forgeai.myTasks.runAi", async (n?: Node) => {
      const t = task(n);
      if (!t) return;
      const instructions = await vscode.window.showInputBox({
        title: `Giao ${t.task.key} cho AI`,
        prompt: "Hướng dẫn thêm cho AI (có thể để trống). AI làm trên nhánh mới và mở PR; không merge.",
        placeHolder: "Ví dụ: viết test cho API",
      });
      if (instructions === undefined) return;
      try {
        await core.runTask(t.task.id, t.project.projectId, instructions || undefined);
      } catch (e) {
        return void fail("không giao được cho AI", e);
      }
      const now = "Chạy ngay trên máy này";
      const c = await vscode.window.showInformationMessage(`Đã giao ${t.task.key} cho AI.`, now);
      if (c === now) await runNext();
      await provider.refresh();
    }),
  );
  return provider;
}
