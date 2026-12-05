import AiRun from "../../../internal/model/ai_run";

/**
 * Theo dõi AI đang làm việc trong một dự án để chặn xoá dự án giữa chừng:
 *  - Claude qua MCP (token ssp_): mỗi lần ghi đánh dấu dự án "đang bận" trong CLAUDE_WINDOW_MS. Một đợt Claude gồm nhiều lần
 *    gọi công cụ cách nhau vài chục giây, nên cửa sổ phải đủ dài để phủ khoảng nghỉ giữa các lần gọi.
 *  - Lượt agent trên máy lập trình viên (ai_runs) đang ở trạng thái đã nhận / đang chạy / đang đẩy nhánh.
 * Lưu trong bộ nhớ tiến trình và (khi có REDIS_URI) cả Redis với TTL = cửa sổ, để nhiều bản Lõi chạy song song cùng thấy
 * (`useRedisForActivity` gọi trong main.ts). Redis lỗi thì vẫn dựa vào bộ nhớ của tiến trình, không chặn việc ghi.
 */
export const CLAUDE_WINDOW_MS = 3 * 60_000;
const ACTIVE_RUN = ["CLAIMED", "RUNNING", "PUSHING"];

const lastClaudeWrite = new Map<string, number>();

/** Phần Redis cần dùng (client `redis` v4 thoả mãn). */
export interface ActivityStore {
  set(key: string, value: string, opts: { PX: number }): Promise<unknown>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<unknown>;
}
let shared: ActivityStore | null = null;
const KEY = (projectId: string) => `forge:claude-activity:${projectId}`;

export function useRedisForActivity(store: ActivityStore | null): void {
  shared = store;
}

export function markClaudeActivity(projectId: string, now = Date.now()): void {
  lastClaudeWrite.set(String(projectId), now);
  shared?.set(KEY(String(projectId)), String(now), { PX: CLAUDE_WINDOW_MS }).catch(() => undefined);
}

export function clearClaudeActivity(projectId: string): void {
  lastClaudeWrite.delete(String(projectId));
  shared?.del(KEY(String(projectId))).catch(() => undefined);
}

async function lastWrite(projectId: string): Promise<number | undefined> {
  const local = lastClaudeWrite.get(projectId);
  if (!shared) return local;
  const remote = Number(await shared.get(KEY(projectId)).catch(() => null)) || undefined;
  return Math.max(local ?? 0, remote ?? 0) || undefined;
}

/** Lý do không được xoá dự án lúc này (tiếng Việt, hiện thẳng cho người dùng), hoặc null nếu được xoá. */
export async function projectBusyReason(projectId: string, now = Date.now()): Promise<string | null> {
  const at = await lastWrite(String(projectId));
  if (at && now - at < CLAUDE_WINDOW_MS) {
    const left = Math.ceil((CLAUDE_WINDOW_MS - (now - at)) / 60_000);
    return `Claude đang ghi vào dự án này. Hãy đợi Claude làm xong (khoảng ${left} phút sau lần ghi cuối) rồi xoá lại.`;
  }
  const run: any = await AiRun.findOne({ project_id: projectId, status: { $in: ACTIVE_RUN } }).select("status").lean();
  if (run) return "Đang có lượt AI chạy task trong dự án này. Hãy đợi lượt chạy kết thúc hoặc huỷ nó rồi xoá lại.";
  return null;
}
