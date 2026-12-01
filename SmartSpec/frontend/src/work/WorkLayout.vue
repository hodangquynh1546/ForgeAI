<script setup>
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { loadProject, syncNow, workhub, workhubErrorMessage } from '@/composables/useWorkhub'
import { useResource } from './useResource'
import { whUser } from './client'
import { onRealtime, realtimeStatus, subscribeProject } from './realtime'
import { WORK_KEY } from './context'
import { METHODOLOGY_LABELS, PROJECT_STATUS_LABELS, STATUS_LABELS } from './labels'
import './work.css'

/**
 * Khung phân hệ Công việc trong ứng dụng chung (thay cho việc mở WorkHub ở tab khác).
 * Tìm dự án Công việc tương ứng với dự án SmartSpec, tải dự án/quy trình/thành viên một lần rồi cung cấp cho trang con.
 */
const route = useRoute()
const ssId = computed(() => String(route.params.id))

const phase = ref('loading') // loading | unlinked | ready | error
const resolveError = ref('')
const whId = ref(null)
const syncing = ref(false)

async function resolve() {
  phase.value = 'loading'
  try {
    await loadProject(ssId.value)
    const p = workhub.projects[ssId.value]
    if (!p?.linked || !p.workhub?.projectId) {
      phase.value = 'unlinked'
      return
    }
    whId.value = p.workhub.projectId
    phase.value = 'ready'
  } catch (e) {
    resolveError.value = workhubErrorMessage ? workhubErrorMessage(e) : String(e?.message || e)
    phase.value = 'error'
  }
}

async function syncAndRetry() {
  syncing.value = true
  try {
    await syncNow(ssId.value)
  } catch {
    // syncNow tự báo lỗi; vẫn thử tìm lại liên kết
  } finally {
    syncing.value = false
    await resolve()
  }
}

watch(ssId, resolve, { immediate: true })

const base = (suffix) => computed(() => (whId.value ? `/api/projects/${whId.value}${suffix}` : null))
const { data: project, error: projectError, reload: reloadProject } = useResource(base(''))
const { data: workflowEntries, reload: reloadWorkflow } = useResource(base('/workflow'))
const { data: members, reload: reloadMembers } = useResource(base('/members'))

const workflow = computed(() => {
  const names = { ...STATUS_LABELS }
  for (const e of workflowEntries.value ?? []) names[e.status] = e.name
  const enabled = (workflowEntries.value ?? []).filter((e) => e.enabled).map((e) => e.status)
  return { names, enabled: enabled.length ? enabled : Object.keys(STATUS_LABELS) }
})
const active = computed(() => project.value?.status !== 'ARCHIVED')
const permissions = computed(() => new Set(project.value?.permissions ?? []))
const can = (permission) => permissions.value.has(permission) && active.value

// Tải lại theo realtime: ai đó đổi gì trong dự án (WebSocket `project.changed`) thì trang con nghe `tick` tải lại.
// Mất kết nối thì thăm dò 30 giây/lần (và khi quay lại tab) cho tới khi nối lại được.
const tick = ref(0)
const bump = () => tick.value++
let debounce = null
function liveChanged(area) {
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    bump()
    if (!area || area === 'project' || area === 'members') reloadProject()
  }, 300)
}
let release = null
let offs = []
watch(
  whId,
  (id) => {
    release?.()
    release = id ? subscribeProject(id) : null
  },
  { immediate: true },
)
let timer = null
function poll() {
  if (document.visibilityState !== 'visible' || phase.value !== 'ready' || realtimeStatus.value === 'open') return
  liveChanged()
}
onMounted(() => {
  offs = [
    onRealtime('project.changed', (f) => f.projectId === whId.value && liveChanged(String(f.area))),
    onRealtime('reconnected', () => liveChanged()),
  ]
  timer = setInterval(poll, 30000)
  document.addEventListener('visibilitychange', poll)
})
onBeforeUnmount(() => {
  release?.()
  offs.forEach((off) => off())
  clearTimeout(debounce)
  clearInterval(timer)
  document.removeEventListener('visibilitychange', poll)
})
watch(tick, () => {
  reloadMembers()
  reloadWorkflow()
})

// Người đang đăng nhập phía Công việc (lọc "việc của tôi", rời dự án, sửa bình luận của mình)
const me = ref(null)
watch(phase, (p) => p === 'ready' && !me.value && whUser().then((u) => (me.value = u)).catch(() => {}))

const issueLink = (id) => `/project/${ssId.value}/work/issues/${id}`

provide(WORK_KEY, { ssId, whId, project, members, workflow, workflowEntries, can, active, tick, bump, issueLink, reloadProject, reloadMembers, reloadWorkflow, me })

const tabs = computed(() => [
  { to: `/project/${ssId.value}/work`, label: 'Tổng quan', exact: true },
  { to: `/project/${ssId.value}/work/backlog`, label: 'Backlog' },
  { to: `/project/${ssId.value}/work/plan`, label: 'AI lập kế hoạch' },
  ...(project.value?.methodology === 'SCRUM' ? [{ to: `/project/${ssId.value}/work/sprints`, label: 'Sprint' }] : []),
  { to: `/project/${ssId.value}/work/board`, label: 'Board' },
  { to: `/project/${ssId.value}/work/runs`, label: 'AI chạy task' },
  { to: `/project/${ssId.value}/work/testing`, label: 'Kiểm thử' },
  { to: `/project/${ssId.value}/work/reports`, label: 'Báo cáo' },
  { to: `/project/${ssId.value}/work/documents`, label: 'Tài liệu' },
  { to: `/project/${ssId.value}/work/meetings`, label: 'Cuộc họp', also: '/work/calendar' },
  { to: `/project/${ssId.value}/work/chat`, label: 'Trao đổi' },
  { to: `/project/${ssId.value}/work/usecases`, label: 'Theo use case' },
  { to: `/project/${ssId.value}/work/members`, label: 'Thành viên' },
  ...(project.value?.permissions?.includes('UPDATE_PROJECT')
    ? [
        { to: `/project/${ssId.value}/work/audit`, label: 'Nhật ký' },
        { to: `/project/${ssId.value}/work/settings`, label: 'Cài đặt' },
      ]
    : []),
])
const isActive = (t) => (t.exact ? route.path === t.to : route.path.startsWith(t.to) || (t.also && route.path.includes(t.also)))
</script>

<template>
  <div class="wk">
    <div v-if="phase === 'loading'" class="wk-card wk-muted">Đang tải phân hệ Công việc…</div>

    <div v-else-if="phase === 'unlinked'" class="wk-card wk-stack">
      <h2>Dự án chưa có phần Công việc</h2>
      <p class="wk-muted">
        Dự án này chưa được tạo bên phân hệ Công việc. Đồng bộ để tạo backlog, sprint và board cho dự án.
      </p>
      <div><button type="button" class="wk-btn" :disabled="syncing" @click="syncAndRetry">{{ syncing ? 'Đang đồng bộ…' : 'Đồng bộ ngay' }}</button></div>
    </div>

    <div v-else-if="phase === 'error'" class="wk-card wk-alert">{{ resolveError }}</div>

    <template v-else>
      <div v-if="projectError" class="wk-card wk-alert">{{ projectError }}</div>
      <div v-else-if="project" class="wk-head">
        <div class="wk-head-main">
          <span class="wk-key">{{ project.key }}</span>
          <span class="wk-muted wk-small">{{ METHODOLOGY_LABELS[project.methodology] }} · {{ project.memberCount }} thành viên</span>
          <span class="wk-badge" :class="`wk-status-${project.status.toLowerCase()}`">{{ PROJECT_STATUS_LABELS[project.status] }}</span>
        </div>
        <nav class="wk-tabs" aria-label="Khu vực Công việc">
          <router-link v-for="t in tabs" :key="t.to" :to="t.to" :class="{ active: isActive(t) }">{{ t.label }}</router-link>
        </nav>
      </div>
      <div v-if="project && !active" class="wk-card wk-info">Dự án đã được lưu trữ: chỉ xem.</div>
      <router-view v-if="project" />
    </template>
  </div>
</template>
