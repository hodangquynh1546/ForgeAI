import { ref } from 'vue'
import { ensureWhToken } from './client'

/**
 * Một WebSocket tới backend Công việc cho cả tab (chép từ WorkHub realtime/RealtimeProvider).
 * Xác thực bằng frame đầu tiên (không đưa token vào URL), ping 25 giây, nối lại với thời gian chờ tăng dần (xin token
 * mới nếu bị từ chối), đăng ký lại các dự án đang theo dõi và phát sự kiện giả `reconnected` để trang tải lại phần lỡ.
 * Sự kiện: `project.changed {projectId, area}`, `notification`, `chat.*`, `doc.*`.
 */
const PING_MS = 25_000
const MAX_BACKOFF_MS = 30_000

export const realtimeStatus = ref('closed') // closed | connecting | open

const listeners = new Map()
const projects = new Map() // projectId -> số người đang theo dõi
let socket = null
let started = false
let attempt = 0
let retry = null
let ping = null
let everConnected = false

function emit(type, frame) {
  listeners.get(type)?.forEach((fn) => {
    try {
      fn(frame)
    } catch (e) {
      console.error(e)
    }
  })
}
function rawSend(payload) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload))
}

async function connect(freshToken = false) {
  realtimeStatus.value = 'connecting'
  let token
  try {
    token = await ensureWhToken(freshToken)
  } catch {
    return scheduleRetry(true)
  }
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  const ws = new WebSocket(`${protocol}://${location.host}/wh/ws`)
  socket = ws
  let ready = false
  ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }))
  ws.onmessage = (event) => {
    let frame
    try {
      frame = JSON.parse(event.data)
    } catch {
      return
    }
    if (frame.type === 'ready') {
      ready = true
      attempt = 0
      realtimeStatus.value = 'open'
      projects.forEach((_, id) => ws.send(JSON.stringify({ type: 'subscribe', projectId: id })))
      ping = setInterval(() => rawSend({ type: 'ping' }), PING_MS)
      if (everConnected) emit('reconnected', frame)
      everConnected = true
    }
    emit(frame.type, frame)
  }
  ws.onclose = () => {
    clearInterval(ping)
    if (socket === ws) socket = null
    realtimeStatus.value = 'connecting'
    // Đóng trước khi sẵn sàng thường là token bị từ chối: lần sau xin token mới.
    scheduleRetry(!ready)
  }
}
function scheduleRetry(freshToken) {
  clearTimeout(retry)
  const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt++)
  retry = setTimeout(() => connect(freshToken), delay)
}

/** Mở kết nối (một lần cho cả tab). */
export function startRealtime() {
  if (started) return
  started = true
  connect()
}

/** Nghe một loại frame (cả `reconnected`); trả về hàm huỷ. */
export function onRealtime(type, fn) {
  const set = listeners.get(type) ?? new Set()
  set.add(fn)
  listeners.set(type, set)
  return () => set.delete(fn)
}

/** Gửi frame nếu socket đang mở; trả về đã gửi hay chưa. */
export function sendRealtime(frame) {
  if (socket?.readyState !== WebSocket.OPEN) return false
  socket.send(JSON.stringify(frame))
  return true
}

/** Theo dõi thay đổi của một dự án (đếm tham chiếu); trả về hàm trả lại. */
export function subscribeProject(projectId) {
  startRealtime()
  const count = projects.get(projectId) ?? 0
  projects.set(projectId, count + 1)
  if (count === 0) rawSend({ type: 'subscribe', projectId })
  return () => {
    const left = (projects.get(projectId) ?? 1) - 1
    if (left <= 0) {
      projects.delete(projectId)
      rawSend({ type: 'unsubscribe', projectId })
    } else projects.set(projectId, left)
  }
}
