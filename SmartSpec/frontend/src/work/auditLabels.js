// Nhãn nhật ký kiểm toán (chép từ WorkHub pages/auditLabels.ts).
import { METHODOLOGY_LABELS, PROJECT_ROLE_LABELS, PROJECT_STATUS_LABELS } from './labels'

const ROLE_LABELS = { OWNER: 'Chủ sở hữu', ADMIN: 'Quản trị viên', MEMBER: 'Thành viên' }
const TEAM_ROLE_LABELS = { LEAD: 'Trưởng nhóm', MEMBER: 'Thành viên' }

/** What each audited action is called. The family (text before the dot) is also a filter in the log. */
export const AUDIT_ACTIONS = {
  'auth.register': 'Đăng ký tài khoản',
  'auth.login': 'Đăng nhập',
  'auth.login_failed': 'Đăng nhập thất bại',
  'auth.password_changed': 'Đổi mật khẩu',
  'account.delete': 'Xóa tài khoản',
  'workspace.create': 'Tạo workspace',
  'workspace.update': 'Sửa thông tin workspace',
  'workspace.member_role_change': 'Đổi vai trò thành viên workspace',
  'workspace.member_remove': 'Xóa thành viên khỏi workspace',
  'workspace.ownership_transfer': 'Chuyển quyền sở hữu workspace',
  'workspace.delete': 'Xóa workspace',
  'invitation.create': 'Tạo lời mời',
  'invitation.revoke': 'Thu hồi lời mời',
  'invitation.accept': 'Chấp nhận lời mời',
  'team.create': 'Tạo team',
  'team.update': 'Sửa team',
  'team.archive': 'Lưu trữ team',
  'team.unarchive': 'Mở lại team',
  'team.delete': 'Xóa team',
  'team.member_add': 'Thêm thành viên vào team',
  'team.member_role_change': 'Đổi vai trò trong team',
  'team.member_remove': 'Xóa thành viên khỏi team',
  'project.create': 'Tạo dự án',
  'project.update': 'Sửa thông tin dự án',
  'project.status_change': 'Đổi trạng thái dự án',
  'project.member_add': 'Thêm thành viên vào dự án',
  'project.member_role_change': 'Đổi vai trò trong dự án',
  'project.member_remove': 'Xóa thành viên khỏi dự án',
  'project.alert_settings': 'Đổi ngưỡng cảnh báo',
  'project.workflow_change': 'Đổi cấu hình cột workflow',
  'sprint.create': 'Tạo sprint',
  'sprint.update': 'Sửa sprint',
  'sprint.start': 'Bắt đầu sprint',
  'sprint.complete': 'Kết thúc sprint',
  'sprint.cancel': 'Hủy sprint',
  'sprint.scope_add': 'Thêm công việc vào sprint',
  'sprint.scope_remove': 'Gỡ công việc khỏi sprint',
  'issue.delete': 'Xóa công việc',
  'document.delete': 'Xóa tài liệu',
  'document.archive': 'Lưu trữ tài liệu',
  'document.unarchive': 'Bỏ lưu trữ tài liệu',
  'document.version_restore': 'Khôi phục phiên bản tài liệu',
  'meeting.delete': 'Xóa cuộc họp',
  'meeting.cancel': 'Hủy cuộc họp',
  'export.project': 'Xuất dữ liệu dự án',
  'export.sprint': 'Xuất dữ liệu sprint',
  'export.team': 'Xuất dữ liệu team',
  'export.workspace': 'Xuất dữ liệu workspace',
  'export.audit_log': 'Xuất nhật ký hoạt động',
}

export const AUDIT_FAMILIES = [
  { value: '', label: 'Mọi hành động' },
  { value: 'auth.', label: 'Tài khoản và đăng nhập' },
  { value: 'account.', label: 'Xóa tài khoản' },
  { value: 'workspace.', label: 'Workspace' },
  { value: 'invitation.', label: 'Lời mời' },
  { value: 'team.', label: 'Team' },
  { value: 'project.', label: 'Dự án' },
  { value: 'sprint.', label: 'Sprint' },
  { value: 'issue.', label: 'Công việc' },
  { value: 'document.', label: 'Tài liệu' },
  { value: 'meeting.', label: 'Cuộc họp' },
  { value: 'export.', label: 'Xuất dữ liệu' },
]

const DETAIL_KEYS = {
  role: 'Vai trò',
  roles: 'Vai trò',
  status: 'Trạng thái',
  kind: 'Loại',
  email: 'Email',
  name: 'Tên',
  member: 'Thành viên',
  methodology: 'Phương pháp',
  format: 'Định dạng',
  goalOutcome: 'Mục tiêu sprint',
  unfinishedTo: 'Việc chưa xong chuyển tới',
}

const DETAIL_VALUES = {
  role: { ...ROLE_LABELS, ...TEAM_ROLE_LABELS, ...PROJECT_ROLE_LABELS },
  roles: { ...ROLE_LABELS, ...TEAM_ROLE_LABELS, ...PROJECT_ROLE_LABELS },
  status: PROJECT_STATUS_LABELS,
  kind: { EMAIL: 'Qua email', LINK: 'Liên kết mời' },
  methodology: METHODOLOGY_LABELS,
}

/** The recorded `key=value; key=value` detail, in Vietnamese words instead of field names and codes. */
export function auditDetail(detail) {
  return detail
    .split('; ')
    .map((part) => {
      const at = part.indexOf('=')
      if (at < 0) return part
      const key = part.slice(0, at)
      const value = part.slice(at + 1)
      const words = value.split(',').map((v) => DETAIL_VALUES[key]?.[v] ?? v).join(', ')
      return `${DETAIL_KEYS[key] ?? key}: ${words}`
    })
    .join(' · ')
}

export const auditActionLabel = (action) => AUDIT_ACTIONS[action] ?? action

/** IP dễ đọc: máy chính mình (IPv6 loopback viết đầy đủ, ::1, 127.0.0.1) → "máy cục bộ"; IPv4 bọc trong IPv6 → IPv4. */
export function displayIp(ip) {
  if (!ip) return ''
  const s = String(ip).trim()
  if (/^(0:){7}1$|^::1$|^127\.0\.0\.1$|^::ffff:127\.0\.0\.1$/.test(s)) return 'máy cục bộ'
  const m = s.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  return m ? m[1] : s
}
