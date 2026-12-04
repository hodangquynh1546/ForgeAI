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
import { useStickyHeight } from '@/utils/stickyStack'

// header Công việc (mã dự án + tab) đứng yên dưới header dự án; bộ lọc của trang con dính ngay dưới (`--wk-top`)
const headEl = ref(null)
useStickyHeight(headEl, '--wk-head-h')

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

// Vừa được thêm vào dự án: quyền bên Công việc đến sau vài giây (đồng bộ thành viên có độ trễ), nên khi chưa xem được
// dự án thì tự thử lại một lúc trước khi báo lỗi.
const RETRY_MS = 4000
const MAX_RETRIES = 10
const retries = ref(0)
let retryTimer = null
function scheduleRetry() {
  clearTimeout(retryTimer)
  if (!projectError.value || retries.value >= MAX_RETRIES) return
  retryTimer = setTimeout(async () => {
    retries.value++
    await reloadProject()
    if (projectError.value) return scheduleRetry()
    reloadMembers()
    reloadWorkflow()
  }, RETRY_MS)
}
watch(projectError, (err) => (err ? scheduleRetry() : (retries.value = 0)))
const waitingAccess = computed(() => !!projectError.value && retries.value < MAX_RETRIES)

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
  clearTimeout(retryTimer)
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

// Thanh tab cấp 1 (gọn) + nhóm "AI" và "Quản lý" có hàng tab con hiện khi đang ở trong nhóm.
const tabs = computed(() => {
  const at = (path) => `/project/${ssId.value}/work${path}`
  const manage = [
    { to: at('/usecases'), label: 'Theo use case' },
    { to: at('/members'), label: 'Thành viên' },
    ...(project.value?.permissions?.includes('UPDATE_PROJECT')
      ? [{ to: at('/audit'), label: 'Nhật ký' }, { to: at('/settings'), label: 'Cài đặt' }]
      : []),
  ]
  return [
    { to: at(''), label: 'Tổng quan', exact: true },
    { to: at('/backlog'), label: 'Backlog' },
    ...(project.value?.methodology === 'SCRUM' ? [{ to: at('/sprints'), label: 'Sprint' }] : []),
    { to: at('/board'), label: 'Board' },
    {
      label: 'AI',
      children: [
        { to: at('/plan'), label: 'Lập kế hoạch' },
        { to: at('/runs'), label: 'AI chạy task' },
        { to: at('/testing'), label: 'Kiểm thử' },
      ],
    },
    {
      label: 'Phát hành',
      children: [
        { to: at('/releases'), label: 'Phát hành' },
        { to: at('/deploys'), label: 'Deploy' },
        { to: at('/errors'), label: 'Lỗi bản deploy' },
      ],
    },
    { to: at('/reports'), label: 'Báo cáo' },
    { to: at('/documents'), label: 'Tài liệu' },
    { to: at('/meetings'), label: 'Cuộc họp', also: '/work/calendar' },
    { to: at('/chat'), label: 'Trao đổi' },
    { label: 'Quản lý', children: manage },
  ].map((t) => (t.children ? { ...t, to: t.children[0].to } : t))
})
const isActive = (t) =>
  t.children
    ? t.children.some((c) => isActive(c))
    : t.exact ? route.path === t.to : route.path.startsWith(t.to) || (t.also && route.path.includes(t.also))
const subTabs = computed(() => tabs.value.find((t) => t.children && isActive(t))?.children ?? null)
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
      <div v-if="waitingAccess" class="wk-card wk-muted">Đang chuẩn bị quyền truy cập phần Công việc cho bạn… (thường mất vài giây sau khi vừa được thêm vào dự án)</div>
      <div v-else-if="projectError" class="wk-card wk-alert">{{ projectError }}</div>
      <div v-else-if="project" ref="headEl" class="wk-head">
        <div class="wk-head-main">
          <span class="wk-key">{{ project.key }}</span>
          <span class="wk-muted wk-small">{{ METHODOLOGY_LABELS[project.methodology] }} · {{ project.memberCount }} thành viên</span>
          <span class="wk-badge" :class="`wk-status-${project.status.toLowerCase()}`">{{ PROJECT_STATUS_LABELS[project.status] }}</span>
        </div>
        <nav class="wk-tabs" aria-label="Khu vực Công việc">
          <router-link v-for="t in tabs" :key="t.label" :to="t.to" :class="{ active: isActive(t) }">{{ t.label }}<span v-if="t.children" aria-hidden="true"> ▾</span></router-link>
        </nav>
        <nav v-if="subTabs" class="wk-subtabs" aria-label="Mục con">
          <router-link v-for="t in subTabs" :key="t.to" :to="t.to" :class="{ active: isActive(t) }">{{ t.label }}</router-link>
        </nav>
      </div>
      <div v-if="project && !active" class="wk-card wk-info">Dự án đã được lưu trữ: chỉ xem.</div>
      <router-view v-if="project" />
    </template>
  </div>
</template>
