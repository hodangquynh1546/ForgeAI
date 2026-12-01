import type { RunStatus } from "../../../../../internal/model/ai_run";

/**
 * Vòng đời AI Run (hàm thuần, có test):
 *
 *   QUEUED → CLAIMED → RUNNING → PUSHING → PR_OPEN → MERGED | CLOSED
 *                         ↘ NEEDS_INFO ↗ (người trả lời → RUNNING lại)
 *   mọi trạng thái chưa kết thúc → ERROR | CANCELLED
 *
 * PR_OPEN giữ nguyên khi CI chạy/xong (kết quả CI nằm ở `ci`), hoặc khi có review. Chạy tiếp từ bình luận review tạo
 * một lượt chạy MỚI (`parent_run_id`) trên cùng nhánh. AI không bao giờ merge hay đặt task DONE.
 */
const NEXT: Record<RunStatus, RunStatus[]> = {
  QUEUED: ["CLAIMED", "CANCELLED", "ERROR"],
  CLAIMED: ["RUNNING", "QUEUED", "CANCELLED", "ERROR"], // QUEUED: thiết bị trả lại việc (mất kết nối trước khi bắt đầu)
  RUNNING: ["PUSHING", "NEEDS_INFO", "CANCELLED", "ERROR"],
  NEEDS_INFO: ["RUNNING", "QUEUED", "CANCELLED", "ERROR"],
  PUSHING: ["PR_OPEN", "CANCELLED", "ERROR"],
  PR_OPEN: ["MERGED", "CLOSED", "ERROR"],
  ERROR: ["QUEUED"], // chạy lại
  CANCELLED: [],
  MERGED: [],
  CLOSED: ["PR_OPEN"], // PR mở lại
};

export const ACTIVE: RunStatus[] = ["QUEUED", "CLAIMED", "RUNNING", "NEEDS_INFO", "PUSHING"];
export const FINAL: RunStatus[] = ["CANCELLED", "MERGED"];

export function canTransition(from: RunStatus, to: RunStatus): boolean {
  return from === to || (NEXT[from] ?? []).includes(to);
}

/** Tên nhánh: `ai/<KEY>-<tiêu đề không dấu>` (≤ 60 ký tự), tất định để chạy tiếp tìm lại được. */
export function branchName(key: string | null, title: string, suffix?: string): string {
  const slug = String(title ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
    .slice(0, 40).replace(/-+$/g, "");
  const head = String(key ?? "task").replace(/[^A-Za-z0-9-]/g, "");
  return `ai/${head}${slug ? `-${slug}` : ""}${suffix ? `-${suffix}` : ""}`;
}
