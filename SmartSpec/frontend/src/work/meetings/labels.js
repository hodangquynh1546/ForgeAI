// Nhãn cuộc họp (chép từ WorkHub pages/meetings/labels.ts).
export const MEETING_TYPE_LABELS = {
  PROJECT_KICKOFF: 'Project Kickoff',
  SPRINT_PLANNING: 'Sprint Planning',
  DAILY_SCRUM: 'Daily Scrum',
  BACKLOG_REFINEMENT: 'Backlog Refinement',
  SPRINT_REVIEW: 'Sprint Review',
  SPRINT_RETROSPECTIVE: 'Sprint Retrospective',
  GENERAL: 'Họp thông thường',
  TECHNICAL: 'Họp kỹ thuật',
}
export const MEETING_TYPES = Object.keys(MEETING_TYPE_LABELS)

export const RESPONSE_LABELS = { INVITED: 'Chưa trả lời', ACCEPTED: 'Sẽ tham dự', TENTATIVE: 'Có thể', DECLINED: 'Từ chối' }

export const REMINDER_OPTIONS = [
  { value: '', label: 'Không nhắc' },
  { value: '5', label: 'Trước 5 phút' },
  { value: '15', label: 'Trước 15 phút' },
  { value: '30', label: 'Trước 30 phút' },
  { value: '60', label: 'Trước 1 giờ' },
  { value: '1440', label: 'Trước 1 ngày' },
]

/** ISO → giá trị ô datetime-local theo múi giờ trình duyệt. */
export function toLocalInput(iso) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export const fromLocalInput = (value) => new Date(value).toISOString()
export const formatTime = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
export const formatDayLong = (iso) => new Date(iso).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })

/** "thứ Hai, 10/11/2026, 09:00 – 10:00" (thêm ngày kết thúc khi họp qua nửa đêm). */
export function formatRange(startsAt, endsAt) {
  const sameDay = new Date(startsAt).toDateString() === new Date(endsAt).toDateString()
  return `${formatDayLong(startsAt)}, ${formatTime(startsAt)} – ${sameDay ? '' : `${formatDayLong(endsAt)}, `}${formatTime(endsAt)}`
}

/** Lưu văn bản trình duyệt đã có (biên bản, tài liệu) thành tệp. */
export function downloadText(fileName, text, type = 'text/markdown;charset=utf-8') {
  const safe = fileName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'forgeai'
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = safe
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
