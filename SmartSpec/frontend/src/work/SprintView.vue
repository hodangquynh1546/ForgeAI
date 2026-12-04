<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDay, localIsoDate, PRIORITY_LABELS, scheduleProgress, SPRINT_STATUS_LABELS, TYPE_LABELS } from './labels'
import SprintForm from './SprintForm.vue'
import SprintPicker from './SprintPicker.vue'
import SprintComplete from './SprintComplete.vue'
import SprintReport from './SprintReport.vue'
import ExportMenu from './ExportMenu.vue'

const route = useRoute()
const { ssId, workflow, active, tick, bump, issueLink } = useWork()
const today = localIsoDate()
const sprintId = computed(() => String(route.params.sprintId))
const { data: detail, error, reload } = useResource(computed(() => `/api/sprints/${sprintId.value}?today=${today}`))
watch(tick, reload)

const sprint = computed(() => detail.value?.sprint ?? null)
const d = computed(() => detail.value?.dashboard ?? null)
const issues = computed(() => detail.value?.issues ?? [])
const open = computed(() => ['FUTURE', 'ACTIVE'].includes(sprint.value?.status))
const closed = computed(() => sprint.value?.status === 'COMPLETED')
const canManage = computed(() => !!detail.value?.permissions.includes('MANAGE_SPRINTS') && active.value)
const progress = computed(() => (sprint.value?.status === 'ACTIVE' ? scheduleProgress(sprint.value.startDate, sprint.value.endDate) : null))
const capacity = computed(() => {
  const cap = sprint.value?.capacityPoints
  if (cap === null || cap === undefined) return null
  const scope = d.value.scopePoints
  return { cap, scope, over: scope > cap, percent: cap === 0 ? 100 : Math.min(100, Math.round((scope / cap) * 100)) }
})

const editing = ref(false)
const actionError = ref(null)
async function run(call) {
  actionError.value = null
  try {
    await call()
  } catch (e) {
    actionError.value = errorMessage(e)
  } finally {
    reload()
    bump()
  }
}
const start = () => run(() => wh(`/api/sprints/${sprint.value.id}/start`, { method: 'POST' }))
const cancel = async () => await appConfirm('Hủy Sprint này? Mọi công việc sẽ quay về Backlog.') && run(() => wh(`/api/sprints/${sprint.value.id}/cancel`, { method: 'POST' }))
const removeIssue = (issue) => run(() => wh(`/api/sprints/${sprint.value.id}/issues/${issue.id}?includeChildren=${issue.childCount > 0}`, { method: 'DELETE' }))
const changed = () => {
  reload()
  bump()
}
</script>

<template>
  <div class="wk-stack">
    <router-link :to="`/project/${ssId}/work/sprints`" class="wk-muted wk-small">← Danh sách Sprint</router-link>
    <div v-if="error" class="wk-card wk-alert">{{ error }}</div>
    <p v-else-if="!detail" class="wk-muted">Đang tải…</p>

    <template v-else>
      <section class="wk-card wk-stack">
        <div class="wk-between">
          <div class="wk-stack" style="gap: 2px">
            <h2 style="font-size: 18px">{{ sprint.name }} <span class="wk-badge" :class="`wk-status-${sprint.status.toLowerCase()}`">{{ SPRINT_STATUS_LABELS[sprint.status] }}</span></h2>
            <span class="wk-muted">{{ formatDay(sprint.startDate) }} → {{ formatDay(sprint.endDate) }}<template v-if="sprint.facilitator"> · điều phối: {{ sprint.facilitator.fullName }}</template></span>
          </div>
          <ExportMenu :options="[{ label: 'Báo cáo sprint', path: `/api/sprints/${sprint.id}/export` }, { label: 'Số liệu theo ngày (burndown/burnup)', path: `/api/sprints/${sprint.id}/export/daily` }]" />
          <div v-if="canManage && open" class="wk-row">
            <button v-if="sprint.status === 'FUTURE'" type="button" class="wk-btn" :disabled="!issues.length" :title="issues.length ? '' : 'Thêm công việc vào Sprint trước'" @click="start">Bắt đầu Sprint</button>
            <router-link v-if="sprint.status === 'ACTIVE'" :to="`/project/${ssId}/work/board`" class="wk-btn wk-btn-secondary">Mở Board</router-link>
            <button type="button" class="wk-btn wk-btn-secondary" @click="editing = !editing">{{ editing ? 'Đóng' : 'Chỉnh sửa' }}</button>
            <button type="button" class="wk-btn wk-btn-danger" @click="cancel">Hủy Sprint</button>
          </div>
        </div>
        <p v-if="sprint.goal" class="wk-prewrap"><strong>Mục tiêu:</strong> {{ sprint.goal }}</p>
        <p v-else-if="open" class="wk-muted wk-small wk-prewrap">Chưa đặt mục tiêu Sprint. Scrum khuyến khích có một mục tiêu rõ ràng trước khi bắt đầu.</p>
        <template v-if="progress">
          <div class="wk-progress"><div :style="{ width: `${progress.percent}%` }" /></div>
          <span class="wk-muted wk-small">{{ progress.finished ? 'Đã qua ngày kết thúc dự kiến.' : `Ngày ${progress.elapsedDays}/${progress.totalDays} · còn ${progress.remainingDays} ngày.` }}</span>
        </template>
        <p v-if="actionError" class="wk-error-line">{{ actionError }}</p>
        <SprintForm v-if="editing" :key="sprint.id + sprint.name" :sprint="sprint" @saved="(editing = false), changed()" />
      </section>

      <section v-if="sprint.status !== 'FUTURE'" class="wk-card wk-stack">
        <h2>{{ closed ? 'Kết quả Sprint' : 'Bảng điều khiển Sprint' }}</h2>
        <div class="wk-stats">
          <div class="wk-stat"><strong>{{ d.totalIssues }}</strong><span class="wk-muted wk-small">Tổng công việc</span></div>
          <div class="wk-stat"><strong>{{ d.todoIssues }}</strong><span class="wk-muted wk-small">Cần làm</span></div>
          <div class="wk-stat"><strong>{{ d.inProgressIssues }}</strong><span class="wk-muted wk-small">Đang làm</span></div>
          <div class="wk-stat"><strong>{{ d.doneIssues }}</strong><span class="wk-muted wk-small">Hoàn thành</span></div>
          <div v-if="!closed" class="wk-stat" :class="{ 'wk-stat-warn': d.blockedIssues > 0 }"><strong>{{ d.blockedIssues }}</strong><span class="wk-muted wk-small">Bị chặn</span></div>
          <div v-if="!closed" class="wk-stat" :class="{ 'wk-stat-warn': d.overdueIssues > 0 }"><strong>{{ d.overdueIssues }}</strong><span class="wk-muted wk-small">Quá hạn</span></div>
          <div class="wk-stat"><strong>{{ d.donePoints }}/{{ d.scopePoints }}</strong><span class="wk-muted wk-small">Story Points đã xong</span></div>
          <div class="wk-stat"><strong>{{ d.remainingPoints }}</strong><span class="wk-muted wk-small">Còn lại (SP)</span></div>
        </div>
        <p class="wk-muted wk-small wk-prewrap">
          Cam kết ban đầu: {{ d.committedPoints ?? '—' }} SP. Sau khi bắt đầu: thêm {{ d.addedIssues }} việc (+{{ d.addedPoints }} SP), bớt {{ d.removedIssues }} việc (−{{ d.removedPoints }} SP). Hoàn thành khối lượng công việc chưa chắc đã đạt mục tiêu Sprint.
        </p>
      </section>

      <template v-if="open">
        <p v-if="!capacity" class="wk-muted wk-small">Khối lượng hiện tại: {{ d.scopePoints }} SP. Đặt “Năng lực” để so sánh với khả năng của team.</p>
        <section v-else class="wk-card wk-stack">
          <h2>Khối lượng so với năng lực</h2>
          <div class="wk-progress" :class="{ 'wk-progress-over': capacity.over }"><div :style="{ width: `${capacity.percent}%` }" /></div>
          <span :class="capacity.over ? 'wk-error-line' : 'wk-muted'">{{ capacity.scope }}/{{ capacity.cap }} SP{{ capacity.over ? ` · vượt năng lực ${capacity.scope - capacity.cap} SP` : '' }}</span>
        </section>
      </template>

      <SprintComplete v-if="sprint.status === 'ACTIVE' && canManage" :sprint="sprint" :unfinished="d.totalIssues - d.doneIssues" @done="changed" />

      <div :class="open && canManage ? 'wk-two' : ''">
        <section class="wk-card wk-stack">
          <h2>Sprint Backlog ({{ issues.length }})</h2>
          <p v-if="!issues.length" class="wk-muted">{{ canManage && open ? 'Chọn công việc ở bên phải để đưa vào Sprint.' : 'Sprint không có công việc.' }}</p>
          <ul class="wk-list">
            <li v-for="issue in issues" :key="issue.id" class="wk-issue">
              <div class="wk-issue-main">
                <div class="wk-issue-title">
                  <span class="wk-key">{{ issue.key }}</span>
                  <span class="wk-type" :class="`wk-type-${issue.type.toLowerCase()}`">{{ TYPE_LABELS[issue.type] }}</span>
                  <router-link :to="issueLink(issue.id)">{{ issue.title }}</router-link>
                  <span v-if="issue.blocked" class="wk-chip wk-blocked">Blocked</span>
                </div>
                <div class="wk-issue-meta">
                  <span>{{ workflow.names[issue.status] }}</span>
                  <span v-if="issue.assignee">{{ issue.assignee.fullName }}</span>
                </div>
              </div>
              <span :class="`wk-priority-${issue.priority.toLowerCase()} wk-small`">{{ PRIORITY_LABELS[issue.priority] }}</span>
              <span class="wk-points">{{ issue.storyPoints ?? '–' }}</span>
              <button v-if="canManage && open" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="removeIssue(issue)">Bỏ khỏi Sprint</button>
            </li>
          </ul>
        </section>
        <SprintPicker v-if="open && canManage" :sprint-id="sprint.id" @added="changed" />
      </div>

      <SprintReport v-if="closed" :sprint-id="sprint.id" />
    </template>
  </div>
</template>
