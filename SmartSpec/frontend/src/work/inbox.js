import axiosClient from '@/utils/axiosClient'
import { wh } from './client'
import { smartspecProjectOf } from './projectMap'

/**
 * Hộp thông báo chung: gộp thông báo của Đặc tả (SmartSpec `/api/notifications/me`) và của Công việc
 * (WorkHub `/api/notifications`) thành một danh sách theo thời gian. Một nguồn lỗi (ví dụ chưa liên kết WorkHub)
 * không làm hỏng nguồn kia: lỗi được trả về trong `errors`.
 */

// Tiêu đề do backend SmartSpec sinh bằng tiếng Anh (giữ làm khoá ổn định), hiển thị bằng tiếng Việt
export const SPEC_TITLES = {
  'Request to join': 'Lời mời tham gia dự án',
  'New Member Joined Project': 'Thành viên mới tham gia dự án',
  'Invitation Declined': 'Lời mời bị từ chối',
  'Project Access Removed': 'Bạn bị gỡ khỏi dự án',
  'Member Left Project': 'Thành viên rời dự án',
  'Project Role Changed': 'Vai trò trong dự án đã đổi',
  'Project Limit Reached': 'Đã đủ số dự án được phép',
}

export const SOURCE_LABELS = { spec: 'Đặc tả', work: 'Công việc' }

function fromSpec(n) {
  return {
    key: `spec:${n._id ?? n.id}`,
    id: String(n._id ?? n.id),
    source: 'spec',
    title: SPEC_TITLES[n.title] ?? n.title,
    body: n.message,
    createdAt: n.created_at,
    read: !!n.is_read,
    alert: false,
    type: n.type,
    link: n.link || '',
  }
}

function fromWork(n) {
  return {
    key: `work:${n.id}`,
    id: String(n.id),
    source: 'work',
    title: n.title,
    body: n.body,
    createdAt: n.createdAt,
    read: !!n.read,
    alert: !!n.alert,
    type: n.type,
    link: n.link || '',
    projectId: n.projectId,
  }
}

/** Tải cả hai nguồn. `size` = số thông báo Công việc tối đa; Đặc tả trả về toàn bộ (ít). */
export async function loadInbox({ size = 30, unreadOnly = false } = {}) {
  const errors = {}
  const [spec, work] = await Promise.all([
    axiosClient
      .get('/api/notifications/me')
      .then((r) => (r.data?.data ?? []).map(fromSpec))
      .catch(() => {
        errors.spec = 'Không tải được thông báo Đặc tả.'
        return []
      }),
    wh(`/api/notifications?size=${size}${unreadOnly ? '&unread=true' : ''}`)
      .then((r) => r)
      .catch(() => {
        errors.work = 'Không tải được thông báo Công việc.'
        return null
      }),
  ])
  const workItems = (work?.items ?? []).map(fromWork)
  const specItems = unreadOnly ? spec.filter((n) => !n.read) : spec
  const items = [...specItems, ...workItems].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  return {
    items,
    unread: spec.filter((n) => !n.read).length + (work?.unread ?? 0),
    unreadBySource: { spec: spec.filter((n) => !n.read).length, work: work?.unread ?? 0 },
    workTotal: work?.total ?? 0,
    workShown: workItems.length,
    errors,
  }
}

export function markRead(item) {
  if (item.read) return Promise.resolve()
  return item.source === 'spec'
    ? axiosClient.patch(`/api/notifications/is-read/${item.id}`, { is_read: true })
    : wh(`/api/notifications/${item.id}/read`, { method: 'POST' })
}

/** Đánh dấu đã đọc mọi thông báo của hai nguồn. */
export async function markAllRead(items) {
  await Promise.all([
    wh('/api/notifications/read-all', { method: 'POST' }).catch(() => {}),
    ...items.filter((n) => n.source === 'spec' && !n.read).map((n) => markRead(n).catch(() => {})),
  ])
}

/**
 * Đường dẫn trong app cho một thông báo, hoặc null nếu không có chỗ để mở.
 * Công việc: liên kết WorkHub (/issues/<id>, /projects/<id>/…) đổi sang trang của dự án SmartSpec tương ứng.
 */
export async function targetOf(item) {
  if (item.type === 'SUPPORT') { // quản trị viên trả lời: mở khung chat hỗ trợ thay vì chuyển trang
    window.dispatchEvent(new CustomEvent('forge:support', { detail: { tab: 'admin' } }))
    return null
  }
  if (item.source === 'spec') {
    if (item.link.startsWith('/')) return item.link
    return ['INVITATION', 'RESPOND TO INVITATION', 'LEAVE THE PROJECT'].includes(item.type) ? '/dashboard' : null
  }
  if (!item.link) return null
  const ss = item.projectId ? await smartspecProjectOf(item.projectId) : null
  if (!ss) return null
  const issue = /^\/issues\/([^/?#]+)/.exec(item.link)
  if (issue) return `/project/${ss}/work/issues/${issue[1]}`
  const inProject = /^\/projects\/[^/]+(\/.*)?$/.exec(item.link)
  return `/project/${ss}/work${inProject?.[1] ?? ''}`
}
