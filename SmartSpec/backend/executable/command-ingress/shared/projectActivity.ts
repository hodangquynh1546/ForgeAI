import AiRun from "../../../internal/model/ai_run";

/**
 * Theo dõi AI đang làm việc trong một dự án để chặn xoá dự án giữa chừng:
 *  - Claude qua MCP (token ssp_): mỗi lần ghi đánh dấu dự án "đang bận" trong CLAUDE_WINDOW_MS. Một đợt Claude gồm nhiều lần
 *    gọi công cụ cách nhau vài chục giây, nên cửa sổ phải đủ dài để phủ khoảng nghỉ giữa các lần gọi.
 *  - Lượt agent trên máy lập trình viên (ai_runs) đang ở trạng thái đã nhận / đang chạy / đang đẩy nhánh.
 * Bộ nhớ trong tiến trình: đủ cho một tiến trình Lõi; chạy nhiều bản thì chuyển sang Redis.
 */
export const CLAUDE_WINDOW_MS = 3 * 60_000;
const ACTIVE_RUN = ["CLAIMED", "RUNNING", "PUSHING"];

const lastClaudeWrite = new Map<string, number>();

export function markClaudeActivity(projectId: string, now = Date.now()): void {
  lastClaudeWrite.set(String(projectId), now);
}

export function clearClaudeActivity(projectId: string): void {
  lastClaudeWrite.delete(String(projectId));
}

/** Lý do không được xoá dự án lúc này (tiếng Việt, hiện thẳng cho người dùng), hoặc null nếu được xoá. */
export async function projectBusyReason(projectId: string, now = Date.now()): Promise<string | null> {
  const at = lastClaudeWrite.get(String(projectId));
  if (at && now - at < CLAUDE_WINDOW_MS) {
    const left = Math.ceil((CLAUDE_WINDOW_MS - (now - at)) / 60_000);
    return `Claude đang ghi vào dự án này. Hãy đợi Claude làm xong (khoảng ${left} phút sau lần ghi cuối) rồi xoá lại.`;
  }
  const run: any = await AiRun.findOne({ project_id: projectId, status: { $in: ACTIVE_RUN } }).select("status").lean();
  if (run) return "Đang có lượt AI chạy task trong dự án này. Hãy đợi lượt chạy kết thúc hoặc huỷ nó rồi xoá lại.";
  return null;
}
