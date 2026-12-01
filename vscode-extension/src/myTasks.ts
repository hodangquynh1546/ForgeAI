import type { MyProjectTasks, MyTask } from "./core";

/**
 * Khung "Việc của tôi" (thanh Explorer): dữ liệu cây dựng bằng hàm thuần (có test), lớp provider chỉ bọc `vscode`.
 * Mỗi dự án là một nút cha, mỗi việc chưa xong được giao cho tôi là một nút con.
 */
export const STATUS_LABELS: Record<string, string> = {
  TO_DO: "Cần làm", IN_PROGRESS: "Đang làm", CODE_REVIEW: "Code review", TESTING: "Kiểm thử", DONE: "Hoàn thành",
};
export const PRIORITY_LABELS: Record<string, string> = { CRITICAL: "Khẩn cấp", HIGH: "Cao", MEDIUM: "Trung bình", LOW: "Thấp" };
export const STATUS_ICONS: Record<string, string> = {
  TO_DO: "circle-large-outline", IN_PROGRESS: "sync", CODE_REVIEW: "git-pull-request", TESTING: "beaker", DONE: "pass",
};

/** Dòng phụ hiển thị cạnh tên việc. */
export function taskDescription(t: MyTask, today = new Date()): string {
  const parts = [STATUS_LABELS[t.status] ?? t.status];
  if (t.priority === "HIGH" || t.priority === "CRITICAL") parts.push(PRIORITY_LABELS[t.priority]);
  if (t.storyPoints != null) parts.push(`${t.storyPoints} điểm`);
  if (t.dueDate) {
    const overdue = t.dueDate < today.toISOString().slice(0, 10);
    parts.push(`${overdue ? "quá hạn " : "hạn "}${t.dueDate.split("-").reverse().join("/")}`);
  }
  if (t.blocked) parts.push("bị chặn");
  if (t.requirementChanged) parts.push("yêu cầu đổi");
  return parts.join(" · ");
}

export function taskTooltip(t: MyTask): string {
  return [
    `${t.key} · ${t.title}`,
    `Trạng thái: ${STATUS_LABELS[t.status] ?? t.status} · Ưu tiên: ${PRIORITY_LABELS[t.priority] ?? t.priority}`,
    t.sprint ? `Sprint: ${t.sprint}` : "Chưa vào sprint",
    t.requirementChanged ? "Use case của task đã đổi: mở trên web để xem khác biệt và chọn giữ/làm lại." : "",
  ].filter(Boolean).join("\n");
}

export type Node =
  | { kind: "project"; project: MyProjectTasks }
  | { kind: "task"; project: MyProjectTasks; task: MyTask }
  | { kind: "message"; text: string; command?: string };

export function rootNodes(state: { signedIn: boolean; error: string | null; projects: MyProjectTasks[] | null }): Node[] {
  if (!state.signedIn) return [{ kind: "message", text: "Đăng nhập ForgeAI để xem việc của bạn", command: "forgeai.signIn" }];
  if (state.error) return [{ kind: "message", text: `Không tải được: ${state.error}`, command: "forgeai.myTasks.refresh" }];
  if (!state.projects) return [{ kind: "message", text: "Đang tải…" }];
  if (!state.projects.length) return [{ kind: "message", text: "Không có việc nào chưa xong được giao cho bạn." }];
  return state.projects.map((project) => ({ kind: "project", project }));
}

export function childNodes(node: Node): Node[] {
  return node.kind === "project" ? node.project.tasks.map((task) => ({ kind: "task", project: node.project, task })) : [];
}

/** Các trạng thái có thể chuyển tới (bỏ trạng thái hiện tại). */
export function nextStatuses(current: string): string[] {
  return Object.keys(STATUS_LABELS).filter((s) => s !== current);
}
