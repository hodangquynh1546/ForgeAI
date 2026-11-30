import { onBeforeUnmount, onMounted } from 'vue'
import { onRealtime, startRealtime } from '../realtime'

/**
 * Trang Tổ chức tải lại khi cấu trúc (workspace/team/dự án/thành viên) hoặc lời mời thay đổi
 * (WebSocket `structure.changed`, `invitations.changed`, `reconnected`).
 */
export function useOrgLive(reload) {
  let offs = []
  let timer = null
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(reload, 300)
  }
  onMounted(() => {
    startRealtime()
    offs = [onRealtime('structure.changed', schedule), onRealtime('invitations.changed', schedule), onRealtime('reconnected', schedule)]
  })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    offs.forEach((off) => off())
  })
}
