<script setup>
import { appPrompt } from '@/utils/dialog'
import { computed, ref, watch } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useWork } from './context'
import { formatDay, ISSUE_TYPES, PRIORITY_LABELS, scheduleProgress, TYPE_LABELS } from './labels'
import WkAvatar from './WkAvatar.vue'

const { ssId, whId, project, active, tick, bump, issueLink, me } = useWork()

const board = ref(null)
const error = ref(null)
const onlyMine = ref(false)
const type = ref('')
const dragOver = ref(null)
const dragId = ref(null)

let seq = 0
async function load() {
  if (!whId.value) return
  const mine = ++seq
  try {
    const data = await wh(`/api/projects/${whId.value}/board`)
    if (mine !== seq) return
    board.value = data
    error.value = null
  } catch (e) {
    if (mine === seq) error.value = errorMessage(e)
  }
}
watch([whId, tick], load, { immediate: true })

const canEdit = computed(() => !!board.value?.permissions.includes('EDIT_ISSUES') && active.value)
const visible = computed(() =>
  (board.value?.issues ?? []).filter((i) => (!onlyMine.value || i.assignee?.id === me.value?.id) && (!type.value || i.type === type.value)),
)
const cardsOf = (status) => visible.value.filter((i) => i.status === status)
const pointsOf = (status) => cardsOf(status).reduce((sum, i) => sum + (i.storyPoints ?? 0), 0)
const sprint = computed(() => board.value?.sprint ?? null)
const progress = computed(() => (sprint.value ? scheduleProgress(sprint.value.startDate, sprint.value.endDate) : null))
const scrum = computed(() => board.value?.methodology === 'SCRUM')

async function mutate(call) {
  error.value = null
  try {
    await call()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    bump()
  }
}

function dragStart(e, issue) {
  e.dataTransfer.setData('text/plain', issue.id)
  e.dataTransfer.effectAllowed = 'move'
  dragId.value = issue.id
}
function dragEnd() {
  dragId.value = null
  dragOver.value = null
}
function moveTo(status, e) {
  e.preventDefault()
  dragOver.value = null
  const id = e.dataTransfer.getData('text/plain')
  const issue = board.value?.issues.find((i) => i.id === id)
  if (!canEdit.value || !issue || issue.status === status) return
  // Thẻ sang cột mới ngay; lần tải lại sau đó lấy theo câu trả lời của máy chủ.
  board.value = { ...board.value, issues: board.value.issues.map((i) => (i.id === id ? { ...i, status } : i)) }
  mutate(() => wh(`/api/issues/${id}/status`, { method: 'PUT', body: { status } }))
}
async function toggleBlocked(issue) {
  if (issue.blocked) return mutate(() => wh(`/api/issues/${issue.id}/blocked`, { method: 'PUT', body: { blocked: false } }))
  const reason = await appPrompt('', { title: 'Đánh dấu bị chặn', label: 'Lý do bị chặn (không bắt buộc)', placeholder: 'Ví dụ: chờ API từ đội khác', confirmLabel: 'Đánh dấu' })
  if (reason === null) return
  return mutate(() => wh(`/api/issues/${issue.id}/blocked`, { method: 'PUT', body: { blocked: true, reason } }))
}
</script>

<template>
  <div class="wk-stack">
    <div v-if="error && !board" class="wk-card wk-alert">{{ error }}</div>
    <p v-else-if="!board" class="wk-muted">Đang tải…</p>

    <section v-else-if="scrum && !sprint" class="wk-card wk-stack">
      <h2>Scrum Board</h2>
      <p class="wk-muted wk-prewrap">Hiện không có Sprint nào đang chạy nên Board trống.</p>
      <router-link :to="`/project/${ssId}/work/sprints`">Đến trang Sprint để lên kế hoạch và bắt đầu →</router-link>
    </section>

    <template v-else>
      <section v-if="sprint" class="wk-card wk-stack">
        <div class="wk-between">
          <h2>
            <router-link :to="`/project/${ssId}/work/sprints/${sprint.id}`">{{ sprint.name }}</router-link>
            <span class="wk-muted wk-small">
              {{ formatDay(sprint.startDate) }} → {{ formatDay(sprint.endDate) }}<template v-if="progress && !progress.finished"> · còn {{ progress.remainingDays }} ngày</template>
            </span>
          </h2>
          <span class="wk-muted wk-small">{{ sprint.donePoints }}/{{ sprint.scopePoints }} SP xong</span>
        </div>
        <p v-if="sprint.goal" class="wk-prewrap">Mục tiêu: {{ sprint.goal }}</p>
      </section>
      <p v-if="!scrum" class="wk-muted wk-small">Kanban: hiện công việc đang mở và công việc vừa hoàn thành trong 14 ngày qua.</p>

      <div class="wk-filters wk-sticky-bar">
        <label class="wk-check"><input v-model="onlyMine" type="checkbox" /> Chỉ việc của tôi</label>
        <select v-model="type" aria-label="Loại">
          <option value="">Mọi loại</option>
          <option v-for="t in ISSUE_TYPES.filter((x) => x !== 'EPIC')" :key="t" :value="t">{{ TYPE_LABELS[t] }}</option>
        </select>
      </div>
      <p v-if="error" class="wk-error-line">{{ error }}</p>

      <div class="wk-board" :style="{ gridTemplateColumns: `repeat(${board.columns.length}, minmax(220px, 1fr))` }">
        <section
          v-for="column in board.columns"
          :key="column.status"
          class="wk-column"
          :class="{ 'wk-column-over': dragOver === column.status }"
          @dragover="canEdit && ($event.preventDefault(), (dragOver = column.status))"
          @dragleave="dragOver = null"
          @drop="moveTo(column.status, $event)"
        >
          <h3>{{ column.name }} <span class="wk-muted wk-small">{{ cardsOf(column.status).length }} · {{ pointsOf(column.status) }} SP</span></h3>
          <article
            v-for="issue in cardsOf(column.status)"
            :key="issue.id"
            class="wk-card-item"
            :class="{ 'wk-card-blocked': issue.blocked, 'wk-card-dragging': dragId === issue.id }"
            :draggable="canEdit"
            @dragstart="dragStart($event, issue)"
            @dragend="dragEnd"
          >
            <div class="wk-row">
              <span class="wk-key">{{ issue.key }}</span>
              <span class="wk-type" :class="`wk-type-${issue.type.toLowerCase()}`">{{ TYPE_LABELS[issue.type] }}</span>
            </div>
            <router-link :to="issueLink(issue.id)" class="wk-card-title">{{ issue.title }}</router-link>
            <span v-if="issue.parent" class="wk-muted wk-small">{{ issue.parent.key }} · {{ issue.parent.title }}</span>
            <span v-if="issue.blocked" class="wk-chip wk-blocked">Blocked{{ issue.blockedReason ? `: ${issue.blockedReason}` : '' }}</span>
            <span v-if="issue.spec?.change" class="wk-chip wk-req-changed" :title="`Yêu cầu đã thay đổi: ${issue.spec.change.fromVersion ?? '(chưa ghi)'} → ${issue.spec.change.toVersion}`">Yêu cầu đổi</span>
            <div class="wk-row wk-small">
              <span :class="`wk-priority-${issue.priority.toLowerCase()}`">{{ PRIORITY_LABELS[issue.priority] }}</span>
              <span class="wk-muted">{{ issue.storyPoints ?? '–' }} SP</span>
              <span v-if="issue.dueDate" class="wk-muted">{{ formatDay(issue.dueDate) }}</span>
              <span style="flex: 1" />
              <WkAvatar :user="issue.assignee" />
              <button v-if="canEdit" type="button" class="wk-link" @click="toggleBlocked(issue)">{{ issue.blocked ? 'Bỏ chặn' : 'Chặn' }}</button>
            </div>
          </article>
          <p v-if="cardsOf(column.status).length === 0" class="wk-muted wk-small">Không có công việc</p>
        </section>
      </div>
      <p class="wk-muted wk-small">Dự án {{ project.key }} · kéo thẻ sang cột khác để đổi trạng thái.</p>
    </template>
  </div>
</template>
