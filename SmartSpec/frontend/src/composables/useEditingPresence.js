import { computed, onBeforeUnmount, reactive, ref, unref, watch } from 'vue'
import { socket } from '@/utils/socket'

/**
 * "Ai đang sửa" theo thời gian thực (socket `editing`, máy chủ chỉ chuyển tiếp trong phòng dự án đã được nhận vào).
 * - Người mở form sửa: `useEditingBeacon(projectId, entity, id, active)` báo "đang sửa" và nhắc lại mỗi 20 giây; đóng form,
 *   rời trang hoặc mất kết nối thì báo thôi.
 * - Người xem: `editorsOf(entity, id)` → danh sách tên người khác đang sửa (mục quá 45 giây không nhắc lại thì bỏ).
 * entity: 'usecase' | 'testcase' | 'table' (bảng dùng tên bảng làm id).
 */
const HEARTBEAT_MS = 20_000
const STALE_MS = 45_000

const state = reactive(new Map()) // `${entity}:${id}` → Map(userId → { name, at })
const now = ref(Date.now())
let listening = false

function listen() {
  if (listening) return
  listening = true
  socket.on('editing', (e) => {
    if (!e?.id || !e.entity || !e.userId) return
    const key = `${e.entity}:${e.id}`
    const who = state.get(key) ?? new Map()
    if (e.on) who.set(e.userId, { name: e.name, at: Date.now() })
    else who.delete(e.userId)
    if (who.size) state.set(key, who)
    else state.delete(key)
  })
  setInterval(() => (now.value = Date.now()), 10_000)
}

/** Tên những người khác đang sửa mục này (mảng, rỗng nếu không ai). */
export function editorsOf(entity, id) {
  listen()
  void now.value // phụ thuộc đồng hồ để mục hết hạn tự biến mất
  const who = state.get(`${entity}:${id}`)
  if (!who) return []
  return [...who.values()].filter((w) => now.value - w.at < STALE_MS).map((w) => w.name)
}

export function useEditors(entity, idRef) {
  return computed(() => {
    const id = unref(idRef)
    return id ? editorsOf(entity, id) : []
  })
}

/** Dạng không cần setup (component Options API): `const b = createBeacon('table'); b.start(projectId, id); b.stop()`. */
export function createBeacon(entity) {
  listen()
  let timer = null
  let sent = null
  const stop = () => {
    clearInterval(timer)
    timer = null
    if (sent) socket.emit('editing', { ...sent, entity, on: false })
    sent = null
  }
  const start = (projectId, id) => {
    stop()
    if (!projectId || !id) return
    sent = { projectId: String(projectId), id: String(id) }
    const ping = () => socket.emit('editing', { ...sent, entity, on: true })
    ping()
    timer = setInterval(ping, HEARTBEAT_MS)
  }
  return { start, stop }
}

/** Báo "đang sửa" khi `activeRef` true (form sửa đang mở) cho mục `idRef`. */
export function useEditingBeacon(projectIdRef, entity, idRef, activeRef) {
  listen()
  let timer = null
  let sent = null // { projectId, id }
  const send = (on, target) => socket.emit('editing', { projectId: target.projectId, entity, id: target.id, on })
  const stop = () => {
    clearInterval(timer)
    timer = null
    if (sent) send(false, sent)
    sent = null
  }
  const start = () => {
    const target = { projectId: unref(projectIdRef), id: unref(idRef) }
    if (!target.projectId || !target.id) return
    stop()
    sent = target
    send(true, target)
    timer = setInterval(() => send(true, target), HEARTBEAT_MS)
  }
  watch(
    () => [unref(activeRef), unref(idRef), unref(projectIdRef)],
    ([active]) => (active ? start() : stop()),
    { immediate: true },
  )
  const onUnload = () => stop()
  window.addEventListener('beforeunload', onUnload)
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', onUnload)
    stop()
  })
  return { stop }
}
