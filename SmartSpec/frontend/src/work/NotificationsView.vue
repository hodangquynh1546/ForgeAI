<script setup>
import axiosClient from '@/utils/axiosClient'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { onRealtime, startRealtime } from './realtime'
import { timeAgo } from './chat/typing'
import { loadInbox, markAllRead, markRead, SOURCE_LABELS, targetOf } from './inbox'
import { socket } from '@/utils/socket'
import './work.css'

/**
 * Mọi thông báo của ứng dụng: Đặc tả (lời mời, thành viên dự án) + Công việc (được giao việc, nhắc tên, họp, cảnh báo
 * tiến độ), lọc theo nguồn; kèm cách nhận từng loại thông báo Công việc. Chuông ở header: `components/NotificationBell.vue`.
 */
const router = useRouter()
const NOTIFICATION_LABELS = {
  ISSUE_ASSIGNED: { name: 'Được giao công việc', hint: 'Khi ai đó giao công việc cho bạn' },
  ISSUE_STATUS_CHANGED: { name: 'Công việc đổi trạng thái', hint: 'Công việc bạn giao hoặc báo cáo được chuyển cột' },
  ISSUE_COMMENTED: { name: 'Bình luận mới', hint: 'Có bình luận ở công việc bạn phụ trách hoặc báo cáo' },
  MENTIONED: { name: 'Được nhắc đến', hint: 'Ai đó gõ @tên bạn trong bình luận hoặc trao đổi' },
  INVITED_TO_TEAM: { name: 'Được thêm vào team', hint: 'Khi bạn được thêm vào một team' },
  INVITED_TO_PROJECT: { name: 'Được thêm vào dự án', hint: 'Khi bạn được thêm vào một dự án' },
  MEETING_INVITED: { name: 'Được mời họp', hint: 'Khi bạn được thêm vào danh sách tham dự' },
  MEETING_CANCELLED: { name: 'Cuộc họp bị hủy', hint: 'Cuộc họp bạn tham dự bị hủy' },
  MEETING_REMINDER: { name: 'Nhắc giờ họp', hint: 'Trước giờ họp theo thời gian nhắc đã đặt' },
  SPRINT_STARTED: { name: 'Sprint bắt đầu', hint: 'Sprint của dự án bạn tham gia bắt đầu' },
  SPRINT_COMPLETED: { name: 'Sprint kết thúc', hint: 'Sprint của dự án bạn tham gia kết thúc' },
  TASK_BLOCKED: { name: 'Công việc bị chặn', hint: 'Việc bạn phụ trách, hoặc cả dự án nếu bạn là quản lý, bị đánh dấu Blocked' },
  ALERT_OVERDUE: { name: 'Quá hạn', hint: 'Công việc đã quá hạn' },
  ALERT_DUE_SOON: { name: 'Sắp đến hạn', hint: 'Công việc sắp đến hạn' },
  ALERT_SPRINT_AT_RISK: { name: 'Sprint có nguy cơ', hint: 'Sprint còn ít ngày mà nhiều việc chưa xong (dành cho người điều hành)' },
  ALERT_SCOPE_CHANGE: { name: 'Phạm vi sprint đổi', hint: 'Sprint thêm nhiều việc sau khi bắt đầu (dành cho người điều hành)' },
  ALERT_OVERLOAD: { name: 'Quá tải', hint: 'Một thành viên đang giữ quá nhiều việc' },
  ALERT_NO_PROGRESS: { name: 'Không có tiến triển', hint: 'Việc đang làm lâu không được cập nhật' },
  REQUIREMENT_CHANGED: { name: 'Yêu cầu đã thay đổi', hint: 'Use case của task đổi ở phiên bản đặc tả mới' },
}

const unreadOnly = ref(false)
const source = ref('all')
const size = ref(30)
const data = ref(null)
async function reload() {
  data.value = await loadInbox({ size: size.value, unreadOnly: unreadOnly.value })
}
watch([unreadOnly, size], reload, { immediate: true })
const items = computed(() => (data.value?.items ?? []).filter((n) => source.value === 'all' || n.source === source.value))
const unreadOf = (src) => (src === 'all' ? data.value?.unread : data.value?.unreadBySource[src]) ?? 0

const prefs = useResource('/api/notification-preferences')
const prefsError = ref(null)
let off = null
const onSpec = () => setTimeout(reload, 600)
onMounted(() => {
  startRealtime()
  off = onRealtime('notification', reload)
  socket.on('notification', onSpec)
})
onBeforeUnmount(() => {
  off?.()
  socket.off('notification', onSpec)
})

const readAll = async () => {
  await markAllRead(data.value?.items ?? [])
  reload()
}

async function open(n) {
  markRead(n).then(reload).catch(() => {})
  const to = await targetOf(n)
  if (to) router.push(to)
}

async function changePref(type, inApp, email) {
  prefsError.value = null
  try {
    await wh('/api/notification-preferences', { method: 'PUT', body: { type, inApp, email } })
    prefs.reload()
  } catch (e) {
    prefsError.value = errorMessage(e)
  }
}
const group = (alert) => (prefs.data.value ?? []).filter((p) => p.alert === alert)

// Email từ Đặc tả (lời mời dự án, admin trả lời hỗ trợ, được nhắc tên): tắt từng loại, thông báo trong app vẫn luôn hiện.
const SPEC_EMAILS = [
  { kind: 'invites', name: 'Lời mời tham gia dự án', hint: 'Email kèm nút Chấp nhận / Từ chối' },
  { kind: 'mentions', name: 'Được nhắc tên trong bình luận', hint: 'Chỉ gửi khi bạn đang không mở ForgeAI' },
  { kind: 'support', name: 'Quản trị viên trả lời hỗ trợ', hint: 'Chỉ gửi khi bạn đang không mở ForgeAI' },
]
const emailOff = ref(null)
const specPrefsError = ref(null)
axiosClient.get('/api/users/me/preferences').then(({ data }) => { emailOff.value = data.data.emailOff ?? [] }).catch(() => { emailOff.value = [] })
async function toggleSpecEmail(kind, on) {
  specPrefsError.value = null
  const next = on ? emailOff.value.filter((k) => k !== kind) : [...emailOff.value, kind]
  try {
    const { data } = await axiosClient.put('/api/users/me/preferences', { emailOff: next })
    emailOff.value = data.data.emailOff
  } catch (e) {
    specPrefsError.value = e?.response?.data?.message || 'Không lưu được cài đặt'
  }
}
</script>

<template>
  <div class="wk" style="padding: 20px var(--gutter); max-width: 1200px; margin: 0 auto">
    <div class="wk-between">
      <h2 style="font-size: 20px">Thông báo</h2>
      <router-link to="/dashboard" class="wk-muted wk-small">← Danh sách dự án</router-link>
    </div>
    <div class="wk-two">
      <section class="wk-col">
        <div class="wk-filters wk-sticky-bar">
          <span class="wk-segmented" role="group" aria-label="Nguồn">
            <button v-for="s in ['all', 'spec', 'work']" :key="s" type="button" :class="{ on: source === s }" @click="source = s">
              {{ s === 'all' ? 'Tất cả nguồn' : SOURCE_LABELS[s] }}{{ unreadOf(s) > 0 ? ` (${unreadOf(s)})` : '' }}
            </button>
          </span>
          <span class="wk-segmented" role="group" aria-label="Lọc">
            <button type="button" :class="{ on: !unreadOnly }" @click="unreadOnly = false">Tất cả</button>
            <button type="button" :class="{ on: unreadOnly }" @click="unreadOnly = true">Chưa đọc</button>
          </span>
          <button v-if="data && data.unread > 0" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="readAll">Đánh dấu đã đọc tất cả</button>
        </div>
        <p v-for="(msg, src) in data?.errors ?? {}" :key="src" class="wk-error-line">{{ msg }}</p>
        <p v-if="!data" class="wk-muted">Đang tải…</p>
        <section v-else-if="items.length === 0" class="wk-card wk-stack">
          <h2>{{ unreadOnly ? 'Bạn đã đọc hết' : 'Chưa có thông báo nào' }}</h2>
          <p class="wk-muted wk-prewrap">Thông báo xuất hiện khi bạn được mời vào dự án, được giao việc, được nhắc đến, có cuộc họp sắp tới hoặc cảnh báo tiến độ.</p>
        </section>
        <button
          v-for="n in items"
          :key="n.key"
          type="button"
          class="wk-card wk-stack"
          :style="{ textAlign: 'left', cursor: 'pointer', gap: '3px', borderLeft: n.read ? '' : '3px solid var(--ink)', font: 'inherit', color: 'var(--text)' }"
          @click="open(n)"
        >
          <span class="wk-row">
            <strong>{{ n.title }}</strong>
            <span class="wk-badge">{{ SOURCE_LABELS[n.source] }}</span>
            <span v-if="n.alert" class="wk-badge">Cảnh báo</span>
            <span v-if="!n.read" class="wk-badge">Mới</span>
          </span>
          <span v-if="n.body" class="wk-muted">{{ n.body }}</span>
          <span class="wk-muted wk-small">{{ timeAgo(n.createdAt) }}</span>
        </button>
        <div v-if="data && source !== 'spec' && data.workTotal > data.workShown">
          <button type="button" class="wk-btn wk-btn-secondary" @click="size += 30">Xem thêm thông báo Công việc ({{ data.workShown }}/{{ data.workTotal }})</button>
        </div>
      </section>

      <section class="wk-card wk-stack">
        <h2>Cách nhận thông báo</h2>
        <h3>Email từ Đặc tả</h3>
        <p class="wk-muted wk-small">Thông báo Đặc tả luôn hiện trong ứng dụng; bỏ chọn để không nhận email loại đó. Email bảo mật (xác thực, đặt lại mật khẩu) luôn được gửi.</p>
        <p v-if="specPrefsError" class="wk-error-line">{{ specPrefsError }}</p>
        <table v-if="emailOff" class="wk-table">
          <thead><tr><th>Loại</th><th>Email</th></tr></thead>
          <tbody>
            <tr v-for="e in SPEC_EMAILS" :key="e.kind">
              <td><strong>{{ e.name }}</strong><div class="wk-muted wk-small">{{ e.hint }}</div></td>
              <td><input type="checkbox" :checked="!emailOff.includes(e.kind)" :aria-label="`${e.name}: email`" @change="toggleSpecEmail(e.kind, $event.target.checked)" /></td>
            </tr>
          </tbody>
        </table>
        <h3>Thông báo Công việc</h3>
        <p class="wk-muted wk-small">Chọn từng loại có hiện trong ứng dụng, gửi email, cả hai hoặc không nhận.</p>
        <p v-if="prefs.error.value || prefsError" class="wk-error-line">{{ prefs.error.value || prefsError }}</p>
        <div v-for="alert in [false, true]" :key="String(alert)" class="wk-stack" style="gap: 4px">
          <h3>{{ alert ? 'Cảnh báo tiến độ' : 'Hoạt động' }}</h3>
          <table class="wk-table">
            <thead><tr><th>Loại</th><th>Trong app</th><th>Email</th></tr></thead>
            <tbody>
              <tr v-for="p in group(alert)" :key="p.type">
                <td><strong>{{ NOTIFICATION_LABELS[p.type]?.name ?? p.type }}</strong><div class="wk-muted wk-small">{{ NOTIFICATION_LABELS[p.type]?.hint }}</div></td>
                <td><input type="checkbox" :checked="p.inApp" :aria-label="`${NOTIFICATION_LABELS[p.type]?.name}: trong app`" @change="changePref(p.type, $event.target.checked, p.email)" /></td>
                <td><input type="checkbox" :checked="p.email" :aria-label="`${NOTIFICATION_LABELS[p.type]?.name}: email`" @change="changePref(p.type, p.inApp, $event.target.checked)" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
</template>
