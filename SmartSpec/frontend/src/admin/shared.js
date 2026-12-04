// Tiện ích dùng chung cho các trang quản trị.
import { humanizeCodes } from '@/utils/logLabels'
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

/** Nhãn hành động / loại đối tượng trong nhật ký: dùng chung với tab Nhật ký của dự án. */
export { ACTION_LABELS, TARGET_LABELS, actionLabel, targetLabel } from '@/utils/logLabels'
export const LEVEL_LABELS = { info: 'Thông tin', warning: 'Cảnh báo', error: 'Lỗi' }

export const FEATURE_LABELS = {
  spec_analysis: 'Phân tích đặc tả', ai_copilot: 'AI Copilot', copilot: 'AI Copilot', ai_task_breakdown: 'AI chia task',
  ai_sprint_planning: 'AI lập sprint', agent: 'Agent viết code (task)', 
  analyzeRequirements: 'AI phân tích yêu cầu', checkConflict: 'AI kiểm tra xung đột', findConflictGroups: 'AI gom nhóm xung đột',
  estimateUseCasesCount: 'AI ước lượng số use case', estimateWithCommitment: 'AI lập danh sách use case', estimateTestCasesCount: 'AI ước lượng số test case',
  generateUseCasesBatch: 'AI sinh use case', generateBatchFromCommitment: 'AI sinh use case', retryGenerateMissingWithBlacklist: 'AI sinh lại use case còn thiếu',
  repairUsecase: 'AI sửa use case', refineInput: 'AI làm sạch tài liệu đầu vào', generateUsecaseDiagram: 'AI sinh sơ đồ use case',
  generateSequenceDiagram: 'AI sinh sơ đồ tuần tự', generateActivityDiagram: 'AI sinh sơ đồ hoạt động', generateDatabase: 'AI thiết kế CSDL',
  generateTestcase: 'AI sinh test case', generateTestCasesBatch: 'AI sinh test case',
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

// ---------------------------------------------------------------- nhật ký: hiển thị chuẩn, không lộ mã
const OBJECT_ID = /\b[a-f0-9]{24}\b/i
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i

/**
 * Nội dung một dòng nhật ký để hiển thị. Nhật ký cũ có câu tiếng Anh hoặc chứa mã (id người dùng, mã phiên…): đổi sang
 * câu tiếng Việt dùng tên người thực hiện, bỏ các mã còn sót.
 */
export function logMessage(l) {
  const who = l?.user_id?.name || l?.user_id?.email || 'Người dùng'
  let m = String(l?.details?.message ?? '').trim()
  if (!m) return ''
  const rules = [
    [/^User "([^"]+)" logged in successfully\.?$/i, (_, e) => `${who !== 'Người dùng' ? who : e} đã đăng nhập`],
    [/^User "([^"]+)" registered and signed in\.?$/i, (_, e) => `${e} đã đăng ký và đăng nhập`],
    [/^User "([^"]+)" changed the password and signed in again\.?$/i, () => `${who} đã đổi mật khẩu và đăng nhập lại`],
    [/^Người dùng "[^"]*" đã đăng xuất.*$/i, () => `${who} đã đăng xuất`],
    [/^Người dùng "([^"]+)" đã đăng ký.*$/i, (_, e) => `${e} đã đăng ký tài khoản`],
    [/^Initial version created automatically\.?$/i, () => 'Tự tạo phiên bản đầu tiên của dự án'],
  ]
  for (const [re, fn] of rules) if (re.test(m)) return m.replace(re, fn)
  m = humanizeCodes(m)
  // mã còn sót trong câu: bỏ phần trong ngoặc chứa mã, thay mã đứng riêng bằng "…"
  m = m.replace(/\s*\((?:[^()]*?)(?:[a-f0-9]{24}|[0-9a-f]{8}-[0-9a-f]{4}-)[^()]*\)/gi, '')
  m = m.replace(new RegExp(`"(${OBJECT_ID.source})"`, 'gi'), who).replace(new RegExp(OBJECT_ID.source, 'gi'), '…').replace(new RegExp(UUID.source, 'gi'), '…')
  return m
}

const FIELD_LABELS = {
  name: 'Tên', description: 'Mô tả', language: 'Ngôn ngữ', status: 'Trạng thái', role: 'Vai trò', email: 'Email', system_role: 'Vai trò hệ thống',
  aiEnabled: 'Bật AI', projectScope: 'Phạm vi dự án', projectIds: 'Dự án được dùng AI', limits: 'Giới hạn AI', note: 'Ghi chú', updatedAt: 'Cập nhật lúc',
  is_active: 'Đang bật', display_name: 'Tên hiển thị', title: 'Tiêu đề', priority: 'Độ ưu tiên', version_number: 'Phiên bản',
}
const VALUE_LABELS = {
  projectScope: { all: 'Mọi dự án', list: 'Chỉ dự án được chọn' },
  language: { 'vi-VN': 'Tiếng Việt', 'en-US': 'Tiếng Anh' },
  system_role: { ADMIN: 'Quản trị viên', PARTICIPANT: 'Người dùng' },
  status: { ACTIVE: 'Đang hoạt động', INACTIVE: 'Bị khoá', accepted: 'Đã tham gia', pending: 'Đang chờ' },
  role: { owner: 'Chủ dự án', editor: 'Người chỉnh sửa', viewer: 'Người xem' },
}
const PERIOD_SHORT = { day: 'Ngày', week: 'Tuần', month: 'Tháng' }
const METRIC_UNIT = { calls: 'lệnh gọi', tokens: 'token', cost_usd: 'USD', runs: 'task' }

function fmtValue(key, v, projectName) {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'Có' : 'Không'
  if (VALUE_LABELS[key]?.[v]) return VALUE_LABELS[key][v]
  if (key === 'limits' && typeof v === 'object') {
    const parts = Object.entries(v).flatMap(([per, ms]) =>
      Object.entries(ms ?? {}).filter(([, n]) => n !== null && n !== undefined).map(([m, n]) => `${PERIOD_SHORT[per] ?? per}: ${fmtNumber(n)} ${METRIC_UNIT[m] ?? m}`))
    return parts.length ? parts.join(' · ') : 'Không giới hạn'
  }
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === 'string' && OBJECT_ID.test(x))) {
      const named = v.map((x) => projectName?.(x)).filter(Boolean)
      return v.length ? (named.length === v.length ? named.join(', ') : `${v.length} mục`) : 'Không có'
    }
    return v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(', ') || 'Không có'
  }
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmtDateTime(v)
  if (typeof v === 'string' && OBJECT_ID.test(v) && v.length === 24) return projectName?.(v) ?? '—'
  if (typeof v === 'object') return Object.entries(v).map(([k, x]) => `${FIELD_LABELS[k] ?? k}: ${fmtValue(k, x, projectName)}`).join(' · ')
  return String(v)
}

/** Các trường thay đổi của một dòng nhật ký: [{ label, before, after }], bỏ trường mã (_id, *_id) và trường không đổi. */
export function logChanges(l, projectName) {
  const before = l?.details?.before ?? {}
  const after = l?.details?.after ?? {}
  if (typeof before !== 'object' || typeof after !== 'object') return []
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])]
    .filter((k) => !/^_?id$|_id$|^__v$|^password|token|hash/i.test(k))
  return keys
    .map((k) => ({ label: FIELD_LABELS[k] ?? k, before: fmtValue(k, before?.[k], projectName), after: fmtValue(k, after?.[k], projectName) }))
    .filter((r) => r.before !== r.after)
}
