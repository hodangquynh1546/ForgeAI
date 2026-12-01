// Nhãn và hàm định dạng của phân hệ Công việc (chép từ WorkHub/frontend/src/pages/{issueLabels,roles}.ts).

export const TYPE_LABELS = {
  EPIC: 'Epic',
  FEATURE: 'Feature',
  USER_STORY: 'User Story',
  TASK: 'Task',
  SUB_TASK: 'Sub-task',
  BUG: 'Bug',
  SPIKE: 'Spike',
}
export const ISSUE_TYPES = Object.keys(TYPE_LABELS)

/** Giống IssueType.allowedParents của backend (backend vẫn là nơi quyết định). */
export const ALLOWED_PARENTS = {
  EPIC: [],
  FEATURE: ['EPIC'],
  USER_STORY: ['EPIC', 'FEATURE'],
  TASK: ['EPIC', 'FEATURE'],
  BUG: ['EPIC', 'FEATURE'],
  SPIKE: ['EPIC', 'FEATURE'],
  SUB_TASK: ['USER_STORY', 'TASK', 'BUG', 'SPIKE'],
}

export const STATUS_LABELS = {
  TO_DO: 'Cần làm',
  IN_PROGRESS: 'Đang làm',
  CODE_REVIEW: 'Code review',
  TESTING: 'Kiểm thử',
  DONE: 'Hoàn thành',
}
export const ISSUE_STATUSES = Object.keys(STATUS_LABELS)

export const PRIORITY_LABELS = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', CRITICAL: 'Khẩn cấp' }
export const ISSUE_PRIORITIES = Object.keys(PRIORITY_LABELS)

export const REFINEMENT_LABELS = { NEW: 'Mới', REFINING: 'Đang làm rõ', READY: 'Sẵn sàng' }
export const REFINEMENTS = Object.keys(REFINEMENT_LABELS)

export const PROJECT_ROLE_LABELS = {
  PROJECT_MANAGER: 'Project Manager',
  PRODUCT_OWNER: 'Product Owner',
  SCRUM_MASTER: 'Scrum Master',
  DEVELOPER: 'Developer',
  QA_ENGINEER: 'QA Engineer',
  STAKEHOLDER: 'Stakeholder',
}
export const PROJECT_ROLES = Object.keys(PROJECT_ROLE_LABELS)

export const PROJECT_STATUS_LABELS = {
  PLANNING: 'Lên kế hoạch',
  ACTIVE: 'Đang thực hiện',
  ON_HOLD: 'Tạm dừng',
  COMPLETED: 'Hoàn thành',
  ARCHIVED: 'Đã lưu trữ',
}
export const METHODOLOGY_LABELS = { SCRUM: 'Scrum', KANBAN: 'Kanban' }

export const SPRINT_STATUS_LABELS = { FUTURE: 'Sắp tới', ACTIVE: 'Đang chạy', COMPLETED: 'Đã hoàn thành', CANCELLED: 'Đã hủy' }

export const FIELD_LABELS = {
  title: 'tiêu đề',
  description: 'mô tả',
  type: 'loại',
  priority: 'độ ưu tiên',
  refinement: 'trạng thái làm rõ',
  parent: 'công việc cha',
  status: 'trạng thái',
  assignee: 'người phụ trách',
  startDate: 'ngày bắt đầu',
  dueDate: 'hạn hoàn thành',
  storyPoints: 'Story Points',
  originalEstimate: 'ước lượng ban đầu (phút)',
  remainingEstimate: 'ước lượng còn lại (phút)',
  acceptanceCriteria: 'tiêu chí chấp nhận',
  labels: 'nhãn',
  blocked: 'cờ Blocked',
  blockedReason: 'lý do bị chặn',
  usecase: 'use case',
  specVersion: 'phiên bản đặc tả',
  requirementDecision: 'quyết định khi yêu cầu đổi',
  requirement: 'yêu cầu (use case)',
}

/** Dịch giá trị kiểu enum trong lịch sử, giữ nguyên phần còn lại. */
export function historyValue(field, value, names = STATUS_LABELS) {
  if (value === null || value === '') return '—'
  if (field === 'status') return names[value] ?? value
  if (field === 'blocked') return value === 'true' ? 'bị chặn' : 'không bị chặn'
  if (field === 'priority') return PRIORITY_LABELS[value] ?? value
  if (field === 'type') return TYPE_LABELS[value] ?? value
  if (field === 'refinement') return REFINEMENT_LABELS[value] ?? value
  if (field === 'requirementDecision') return { KEEP: 'giữ, theo phiên bản mới', REWORK: 'làm lại' }[value] ?? value
  return value
}

/** 90 → "1h 30m". */
export function formatMinutes(minutes) {
  if (minutes === null || minutes === undefined) return '—'
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h ? `${h}h` : '', m ? `${m}m` : ''].filter(Boolean).join(' ') || '0m'
}
export function hoursToMinutes(hours) {
  const value = parseFloat(String(hours).replace(',', '.'))
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 60) : null
}
export function minutesToHours(minutes) {
  return minutes === null || minutes === undefined ? '' : String(Math.round((minutes / 60) * 100) / 100)
}

/** yyyy-mm-dd → dd/mm/yyyy. */
export function formatDay(day) {
  if (!day) return '—'
  const [y, m, d] = day.split('-')
  return `${d}/${m}/${y}`
}
export function formatDateTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
}
export function localIsoDate(offsetDays = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function scheduleProgress(startDate, endDate, today = new Date()) {
  if (!startDate || !endDate) return null
  const day = (iso) => new Date(`${iso}T00:00:00`).getTime()
  const start = day(startDate)
  const end = day(endDate)
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const DAY = 86_400_000
  const totalDays = Math.round((end - start) / DAY) + 1
  const elapsedDays = Math.min(Math.max(Math.round((now - start) / DAY) + 1, 0), totalDays)
  return {
    totalDays,
    elapsedDays,
    remainingDays: totalDays - elapsedDays,
    percent: Math.round((elapsedDays / totalDays) * 100),
    notStarted: now < start,
    finished: now > end,
  }
}

export const GOAL_OUTCOME_LABELS = { ACHIEVED: 'Đạt mục tiêu', PARTIALLY_ACHIEVED: 'Đạt một phần', NOT_ACHIEVED: 'Không đạt' }

export const INVITATION_ROLE_LABEL = (role) => PROJECT_ROLE_LABELS[role] ?? role

/** Cắt giữa ảnh thành hình vuông JPEG nhỏ (ảnh dự án, ảnh đại diện). */
export async function resizeToSquare(file, size = 256) {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    const side = Math.min(bitmap.width, bitmap.height)
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Không mã hoá được ảnh'))), 'image/jpeg', 0.9))
  } finally {
    bitmap.close()
  }
}

export const ROLE_LABELS = { OWNER: 'Chủ sở hữu', ADMIN: 'Quản trị viên', MEMBER: 'Thành viên' }
export const TEAM_ROLE_LABELS = { LEAD: 'Trưởng nhóm', MEMBER: 'Thành viên' }
export const INVITATION_STATUS_TEXT = {
  PENDING: 'Đang chờ',
  ACCEPTED: 'Lời mời này đã được chấp nhận.',
  DECLINED: 'Lời mời này đã bị từ chối.',
  REVOKED: 'Lời mời này đã bị thu hồi.',
  EXPIRED: 'Lời mời này đã hết hạn.',
}
/** Vai trò trong lời mời: dự án, team hoặc workspace. */
export function invitationRoleLabel(teamId, role, projectId = null) {
  if (projectId) return PROJECT_ROLE_LABELS[role] ?? role
  return teamId ? (TEAM_ROLE_LABELS[role] ?? role) : (ROLE_LABELS[role] ?? role)
}
