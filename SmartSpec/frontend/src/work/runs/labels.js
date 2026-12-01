/** Nhãn cho lượt chạy AI coding agent (`/api/ai-runs`), CI và kiểm thử. */
export const RUN_STATUS = {
  QUEUED: { label: 'Chờ máy nhận', hint: 'Chờ VS Code (extension ForgeAI) của người chạy nhận việc' },
  CLAIMED: { label: 'Đang chuẩn bị', hint: 'Máy đã nhận việc, đang lấy mã nguồn và tạo nhánh' },
  RUNNING: { label: 'AI đang làm', hint: 'Agent đang sửa code và chạy test' },
  NEEDS_INFO: { label: 'Cần trả lời', hint: 'Agent cần thêm thông tin để làm tiếp' },
  PUSHING: { label: 'Đang mở PR', hint: 'Đẩy nhánh và mở pull request' },
  PR_OPEN: { label: 'PR đang mở', hint: 'Chờ CI và review. AI không tự merge' },
  ERROR: { label: 'Lỗi', hint: 'Có thể chạy lại' },
  CANCELLED: { label: 'Đã huỷ', hint: '' },
  MERGED: { label: 'Đã merge', hint: 'Người review đã merge PR' },
  CLOSED: { label: 'PR đã đóng', hint: 'PR bị đóng mà không merge' },
}
export const ACTIVE = ['QUEUED', 'CLAIMED', 'RUNNING', 'NEEDS_INFO', 'PUSHING']
export const isActive = (status) => ACTIVE.includes(status)

export const EVENT_LABELS = {
  status: 'Trạng thái', log: 'Nhật ký', test: 'Test', ci: 'CI', review: 'Review', pr: 'PR', error: 'Lỗi', question: 'Câu hỏi', answer: 'Trả lời',
}
export const CI_CONCLUSION = {
  success: 'Đạt', failure: 'Hỏng', cancelled: 'Đã huỷ', timed_out: 'Quá giờ', action_required: 'Cần thao tác', neutral: 'Trung tính', skipped: 'Bỏ qua',
}
export const CI_STATUS = { queued: 'Đang chờ', in_progress: 'Đang chạy', completed: 'Xong' }
export const REVIEW_STATE = { approved: 'Đã duyệt', changes_requested: 'Yêu cầu sửa', commented: 'Có bình luận' }
export const CASE_STATUS = { passed: 'Đạt', failed: 'Hỏng', error: 'Lỗi', skipped: 'Bỏ qua' }

export function runError(e, fallback) {
  const d = e?.response?.data
  const known = {
    REPO_NOT_LINKED: 'Dự án chưa liên kết kho GitHub. Chủ dự án liên kết ở Cài đặt của phần Công việc.',
    RUN_ACTIVE: 'Task đang có một lượt chạy chưa xong.',
    TASK_DONE: 'Task đã hoàn thành.',
    SESSION_TOKEN_REQUIRED: 'Hãy đăng nhập lại trên web rồi thử lại.',
  }
  return known[d?.code] ?? d?.message ?? fallback
}

export const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })}`
export function duration(from, to) {
  if (!from) return '—'
  const s = Math.max(0, Math.round(((to ? new Date(to) : new Date()) - new Date(from)) / 1000))
  if (s < 60) return `${s} giây`
  if (s < 3600) return `${Math.round(s / 60)} phút`
  return `${Math.floor(s / 3600)} giờ ${Math.round((s % 3600) / 60)} phút`
}
