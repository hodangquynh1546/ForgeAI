import { reactive, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { socket } from '@/utils/socket'

/**
 * Trạng thái liên kết SmartSpec ↔ WorkHub (qua ForgeBridge), dùng chung cho cả app.
 * - user: đã liên kết tài khoản WorkHub chưa (nếu chưa → hiện modal đăng nhập/đăng ký)
 * - projects[projectId]: link WorkHub của dự án + trạng thái đồng bộ
 * - progress[useCaseKey]: tiến độ triển khai (issue WorkHub) của từng use case
 */
const LATER_MS = 24 * 60 * 60 * 1000
function laterKey() {
  const uid = localStorage.getItem('userId')
  return uid ? `wh-link-later:${uid}` : null
}
function laterActive() {
  const key = laterKey()
  const at = key ? Number(localStorage.getItem(key)) : 0
  return !!at && Date.now() - at < LATER_MS
}

export const workhub = reactive({
  loaded: false,
  bridge: true,
  linked: false,
  email: '',
  modalOpen: false,
  dismissed: laterActive(), // người dùng bấm "Để sau": không hỏi lại trong 24 giờ (kể cả khi tải lại trang, mở tab mới)
  projects: {},
  progress: {},
  bugs: {}, // test case lineage/_id -> bug WorkHub
})

let listening = false

// Ghi nhớ "Để sau" theo tài khoản (localStorage), hết hạn sau 24 giờ.
watch(() => workhub.dismissed, (v) => {
  const key = laterKey()
  if (!key) return
  if (v) localStorage.setItem(key, String(Date.now()))
  else localStorage.removeItem(key)
})

/** Dạng ForgeBridge trả về (camelCase) → dạng lưu trong use case (snake_case). */
export const progressToImplementation = (p) => ({
  issue_key: p.issueKey, issue_id: p.issueId, url: p.url, status: p.status, priority: p.priority,
  assignee: p.assignee?.name ?? null, assignee_avatar: p.assignee?.avatar ?? null,
  sprint: p.sprint?.name ?? null, sprint_status: p.sprint?.status ?? null,
  start_date: p.startDate, due_date: p.dueDate, story_points: p.storyPoints,
  blocked: p.blocked, blocked_reason: p.blockedReason, done_at: p.doneAt, deleted: p.deleted,
})

// Trả về bản reactive (đọc lại qua `workhub`): `a[k] ??= obj` trả về obj thô, ghi vào đó không làm giao diện cập nhật.
const ensureProject = (id) => {
  workhub.projects[id] ??= { loaded: false, linked: false, sync: 'idle', workhub: null, items: {}, lastSyncedAt: null }
  return workhub.projects[id]
}

function onEvent(e) {
  if (e?.type === 'WORKHUB_SYNC') {
    const p = ensureProject(e.projectId)
    p.sync = e.state
    if (e.workhub) { p.workhub = e.workhub; p.linked = true }
    if (e.state === 'paused') p.paused = true
    else if (e.state === 'syncing' || e.state === 'synced') p.paused = false
    if (e.state === 'synced') loadProject(e.projectId)
    if (e.state === 'link_required' && !workhub.linked && !workhub.dismissed) workhub.modalOpen = true
  } else if (e?.type === 'WORKHUB_BUG') {
    workhub.bugs[e.key] = e.bug
  } else if (e?.type === 'WORKHUB_PROGRESS') {
    workhub.progress[e.key] = e.implementation
  }
}

function listen() {
  if (listening) return
  listening = true
  socket.on('workhub_event', onEvent)
}

/**
 * Mở một liên kết WorkHub ngay trong ứng dụng chung (phân hệ Công việc, `src/work/`): liên kết tới công việc
 * (`/issues/<id>`) mở trang chi tiết, còn lại mở mục Công việc của dự án đang xem. Ngoài trang dự án (không biết dự
 * án SmartSpec nào) thì vẫn mở WorkHub ở tab mới bằng vé đăng nhập một lần.
 */
export async function openWorkhub(url) {
  const { default: router } = await import('@/router')
  const ss = router.currentRoute.value.params.id
  if (ss) {
    const path = url ? new URL(url, window.location.origin).pathname : ''
    const issue = /^\/issues\/([^/?#]+)/.exec(path)
    return router.push(issue ? `/project/${ss}/work/issues/${issue[1]}` : `/project/${ss}/work`)
  }
  return openWorkhubTab(url)
}

/**
 * Mở WorkHub ở tab mới, đã đăng nhập đúng tài khoản này (vé đăng nhập một lần), thay vì mở thẳng liên kết: trình
 * duyệt có thể đang giữ phiên WorkHub của tài khoản khác và sẽ báo "không tìm thấy dự án".
 */
export async function openWorkhubTab(url) {
  const tab = window.open('', '_blank') // mở tab ngay trong lúc bấm để không bị chặn popup
  try {
    let next = '/workspaces'
    if (url) { const u = new URL(url, window.location.origin); next = u.pathname + u.search }
    const { data } = await axiosClient.post('/api/workhub/sso', { next })
    if (tab) tab.location.href = data.data.url
    else window.location.href = data.data.url
  } catch (e) {
    if (tab) tab.close()
    throw e
  }
}

export async function fetchUserStatus() {
  listen()
  try {
    const { data } = await axiosClient.get('/api/workhub/status')
    const s = data.data
    workhub.bridge = !!s.bridge
    workhub.core = !!s.core // giai đoạn 2: Bridge tắt, Lõi nối thẳng module Công việc (không liên kết tài khoản, không đồng bộ tay)
    workhub.linked = !!s.linked
    workhub.email = s.email || ''
  } catch {
    workhub.bridge = false
    workhub.core = false
  } finally {
    workhub.loaded = true
  }
  return workhub
}

/** Hỏi người dùng liên kết WorkHub nếu họ chưa có (gọi khi vào các trang sau đăng nhập). */
export async function promptLinkIfNeeded(stillWanted = () => true) {
  if (!workhub.loaded) await fetchUserStatus()
  // userId có thể chỉ có sau khi đăng nhập (module đã nạp trước đó): đọc lại lựa chọn "Để sau" của đúng tài khoản
  if (!workhub.dismissed && laterActive()) workhub.dismissed = true
  // Trang có thể đã đổi trong lúc chờ (vd. đăng nhập xong chuyển sang /admin): hỏi lại trước khi mở.
  if (workhub.bridge && !workhub.linked && !workhub.dismissed && stillWanted()) workhub.modalOpen = true
}

export async function linkAccount({ email, password, register, fullName }) {
  const { data } = await axiosClient.post('/api/workhub/link', { email, password, register, fullName })
  workhub.linked = true
  workhub.email = data.data.email
  workhub.modalOpen = false
  return data.data
}

export async function loadProject(projectId) {
  listen()
  const p = ensureProject(projectId)
  try {
    const { data } = await axiosClient.get(`/api/workhub/projects/${projectId}`)
    const s = data.data
    p.linked = !!s.linked
    p.workhub = s.workhub || null
    p.items = s.items || {}
    p.lastSyncedAt = s.lastSyncedAt || null
    p.paused = !!s.paused
    p.archived = !!s.archived
    for (const [key, it] of Object.entries(p.items)) {
      if (it.progress) workhub.progress[key] = { ...progressToImplementation(it.progress), removed: it.removed }
    }
  } catch {
    /* Bridge tắt: giữ trạng thái cũ */
  } finally {
    p.loaded = true
  }
  return p
}

export async function syncNow(projectId) {
  const p = ensureProject(projectId)
  p.sync = 'syncing'
  try {
    await axiosClient.post(`/api/workhub/projects/${projectId}/sync`)
  } catch (e) {
    p.sync = e.response?.data?.code === 'WORKHUB_LINK_REQUIRED' ? 'link_required' : 'error'
    throw e
  }
}

/** Huỷ liên kết tài khoản WorkHub của tôi (token bị thu hồi; task/tài liệu đã tạo vẫn còn). */
export async function unlinkAccount() {
  await axiosClient.delete('/api/workhub/link')
  workhub.linked = false
  workhub.email = ''
  workhub.dismissed = true // đã chủ động huỷ: đừng bật lại modal ngay
}

/** Chủ dự án tạm dừng/tiếp tục đồng bộ một dự án. */
export async function setProjectPaused(projectId, paused) {
  await axiosClient.put(`/api/workhub/projects/${projectId}/paused`, { paused })
  ensureProject(projectId).paused = paused
}

export const workhubErrorMessage = (e) =>
  e?.response?.data?.message || e?.message || 'Có lỗi xảy ra, thử lại sau'
