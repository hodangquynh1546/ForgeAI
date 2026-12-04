// Tiện ích dùng chung cho các trang quản trị.
export const apiError = (e, fallback = 'Có lỗi xảy ra') =>
  e?.response?.data?.message || e?.response?.data?.error || e?.message || fallback

const dtf = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const df = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })
export const fmtDateTime = (v) => (v ? dtf.format(new Date(v)) : '—')
export const fmtDate = (v) => (v ? df.format(new Date(v)) : '—')
export const fmtNumber = (n) => new Intl.NumberFormat('vi-VN').format(n ?? 0)

/** "3 phút trước", "hôm qua"… cho dòng thời gian. */
export function fromNow(v) {
  if (!v) return '—'
  const s = Math.round((Date.now() - new Date(v).getTime()) / 1000)
  if (s < 60) return 'vừa xong'
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`
  if (s < 172800) return 'hôm qua'
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} ngày trước`
  return fmtDate(v)
}

export const initials = (name, email) => (name || email || '?').trim().charAt(0).toUpperCase()

export async function copyText(text, toast) {
  try {
    await navigator.clipboard.writeText(text)
    toast?.info('Đã chép')
  } catch {
    toast?.error('Trình duyệt chặn sao chép')
  }
}

/** Nhãn tiếng Việt cho hành động trong nhật ký. */
export const ACTION_LABELS = {
  login: 'Đăng nhập', logout: 'Đăng xuất', failed_login: 'Đăng nhập thất bại', create_user: 'Tạo tài khoản', update_user: 'Cập nhật tài khoản',
  create_project: 'Tạo dự án', update_project: 'Sửa dự án', delete_project: 'Xoá dự án', restore_project: 'Khôi phục dự án',
  create_input: 'Thêm đầu vào', update_input: 'Sửa đầu vào', delete_input: 'Xoá đầu vào',
  generate_output: 'Sinh kết quả', update_output: 'Sửa kết quả', delete_output: 'Xoá kết quả', export_data: 'Xuất dữ liệu',
  create_version: 'Tạo phiên bản', update_version: 'Sửa phiên bản', delete_version: 'Xoá phiên bản', rollback: 'Quay lại phiên bản',
  generate_data: 'Sinh dữ liệu', update_data: 'Sửa dữ liệu', delete_data: 'Xoá dữ liệu', resolve_conflict: 'Giải quyết xung đột',
  invite_member: 'Mời thành viên', accept_invite: 'Nhận lời mời', reject_invite: 'Từ chối lời mời', cancel_invite: 'Huỷ lời mời',
  remove_member: 'Xoá thành viên', leave_project: 'Rời dự án', change_member_role: 'Đổi vai trò thành viên',
  create_table: 'Tạo bảng', update_table: 'Sửa bảng', delete_table: 'Xoá bảng', create_column: 'Tạo cột', update_column: 'Sửa cột',
  delete_column: 'Xoá cột', create_relation: 'Tạo quan hệ', update_relation: 'Sửa quan hệ', delete_relation: 'Xoá quan hệ',
  performance: 'Hiệu năng', deploy: 'Triển khai', startup: 'Khởi động',
}
export const TARGET_LABELS = {
  system: 'Hệ thống', project: 'Dự án', member: 'Thành viên', input: 'Đầu vào', output: 'Kết quả', version: 'Phiên bản',
  requirement_model: 'Mô hình yêu cầu', diagram: 'Sơ đồ', testcase: 'Test case', database: 'CSDL', user: 'Người dùng',
}
export const LEVEL_LABELS = { info: 'Thông tin', warning: 'Cảnh báo', error: 'Lỗi' }

export const FEATURE_LABELS = {
  spec_analysis: 'Phân tích đặc tả', ai_copilot: 'AI Copilot', copilot: 'AI Copilot', ai_task_breakdown: 'AI chia task',
  ai_sprint_planning: 'AI lập sprint', agent: 'Agent viết code (task)',
}
export const PERIOD_LABELS = { day: 'Hôm nay', week: 'Tuần này', month: 'Tháng này' }
export const METRIC_LABELS = { calls: 'Lệnh gọi AI', tokens: 'Token', cost_usd: 'Chi phí (USD)', runs: 'Task giao cho AI' }
export const fmtUsd = (n) => `$${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(n ?? 0)}`
export const fmtCompact = (n) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(n ?? 0)

/** Chính sách trống (không giới hạn riêng). */
export const emptyPolicy = () => ({ aiEnabled: true, projectScope: 'all', projectIds: [], limits: { day: {}, week: {}, month: {} }, note: '' })
/** Có giới hạn riêng nào không (nhãn "Có giới hạn"). */
export const hasRestriction = (p) =>
  !!p && (!p.aiEnabled || p.projectScope === 'list' || ['day', 'week', 'month'].some((k) => Object.values(p.limits?.[k] ?? {}).some((v) => v !== null && v !== undefined && v !== '')))
