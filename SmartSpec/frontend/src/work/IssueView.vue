<script setup>
import { appConfirm, appPrompt } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import {
  ALLOWED_PARENTS, FIELD_LABELS, formatDateTime, formatDay, formatMinutes, historyValue, ISSUE_TYPES, PRIORITY_LABELS, REFINEMENT_LABELS, TYPE_LABELS,
} from './labels'
import IssueEditForm from './IssueEditForm.vue'
import IssueComments from './IssueComments.vue'
import RelatedDocuments from './documents/RelatedDocuments.vue'
import RequirementPanel from './RequirementPanel.vue'
import IssueRuns from './runs/IssueRuns.vue'

const route = useRoute()
const router = useRouter()
const { ssId, project, members, workflow, active, tick, bump, issueLink } = useWork()

const issueId = computed(() => String(route.params.issueId))
const { data: detail, error: loadError, reload } = useResource(computed(() => `/api/issues/${issueId.value}`))
const { data: history, reload: reloadHistory } = useResource(computed(() => `/api/issues/${issueId.value}/activity`))
watch(tick, () => {
  reload()
  reloadHistory()
})

const issue = computed(() => detail.value?.issue ?? null)
const perms = computed(() => new Set(detail.value?.permissions ?? []))
const canEdit = computed(() => perms.value.has('EDIT_ISSUES') && active.value)
const canDelete = computed(() => perms.value.has('MANAGE_BACKLOG') && active.value)
const canComment = computed(() => perms.value.has('COMMENT') && active.value)
const canModerate = computed(() => perms.value.has('UPDATE_PROJECT'))
const childTypes = computed(() => (issue.value ? ISSUE_TYPES.filter((t) => ALLOWED_PARENTS[t].includes(issue.value.type)) : []))
const children = computed(() => detail.value?.children ?? [])
const childDone = computed(() => children.value.filter((c) => c.status === 'DONE').length)

const editing = ref(false)
const error = ref(null)
async function run(call) {
  error.value = null
  try {
    await call()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    reload()
    reloadHistory()
    bump()
  }
}

const setStatus = (status) => run(() => wh(`/api/issues/${issue.value.id}/status`, { method: 'PUT', body: { status } }))
const assign = (id) => run(() => wh(`/api/issues/${issue.value.id}/assignee`, { method: 'PUT', body: { assigneeId: id || null } }))
async function toggleBlocked() {
  if (issue.value.blocked) return run(() => wh(`/api/issues/${issue.value.id}/blocked`, { method: 'PUT', body: { blocked: false } }))
  const reason = await appPrompt('', { title: 'Đánh dấu bị chặn', label: 'Lý do bị chặn (không bắt buộc)', placeholder: 'Ví dụ: chờ API từ đội khác', confirmLabel: 'Đánh dấu' })
  if (reason !== null) run(() => wh(`/api/issues/${issue.value.id}/blocked`, { method: 'PUT', body: { blocked: true, reason } }))
}
async function remove() {
  if (!await appConfirm(`Xóa ${issue.value.key}? Lịch sử sẽ được giữ nhưng công việc biến mất khỏi Backlog.`)) return
  try {
    await wh(`/api/issues/${issue.value.id}`, { method: 'DELETE' })
    // rời trang trước rồi mới báo tải lại, nếu không trang này tự tải lại công việc vừa xoá (404)
    await router.push(`/project/${ssId.value}/work/backlog`)
    bump()
  } catch (e) {
    error.value = errorMessage(e)
  }
}

// Công việc con
const child = reactive({ type: null, title: '' })
watch(childTypes, (t) => (child.type = t[0] ?? null), { immediate: true })
const addChild = () =>
  run(async () => {
    await wh(`/api/projects/${issue.value.projectId}/issues`, { method: 'POST', body: { type: child.type, title: child.title, parentId: issue.value.id } })
    child.title = ''
  })

// Checklist
const newItem = ref('')
const toggleItem = (item, done) => run(() => wh(`/api/checklist/${item.id}`, { method: 'PUT', body: { done } }))
const removeItem = (item) => run(() => wh(`/api/checklist/${item.id}`, { method: 'DELETE' }))
const addItem = () =>
  run(async () => {
    await wh(`/api/issues/${issue.value.id}/checklist`, { method: 'POST', body: { text: newItem.value } })
    newItem.value = ''
  })

const fromSpec = computed(() => issue.value?.externalRef?.startsWith('smartspec:usecase/'))
</script>

<template>
  <div class="wk-stack">
    <router-link :to="`/project/${ssId}/work/backlog`" class="wk-muted wk-small">← Backlog · {{ project.key }}</router-link>
    <div v-if="loadError" class="wk-card wk-alert">{{ loadError }}</div>
    <p v-else-if="!issue" class="wk-muted">Đang tải…</p>

    <template v-else>
      <div class="wk-between">
        <div class="wk-stack" style="gap: 4px">
          <span class="wk-row wk-small wk-muted">
            <span class="wk-key">{{ issue.key }}</span>
            <span class="wk-type" :class="`wk-type-${issue.type.toLowerCase()}`">{{ TYPE_LABELS[issue.type] }}</span>
            <template v-if="issue.parent">· thuộc <router-link :to="issueLink(issue.parent.id)">{{ issue.parent.key }} {{ issue.parent.title }}</router-link></template>
          </span>
          <h2 style="font-size: 18px">{{ issue.title }}</h2>
          <span v-if="fromSpec" class="wk-small wk-muted">Nguồn: <router-link :to="`/project/${ssId}/editor`">use case trong Đặc tả</router-link></span>
        </div>
        <div class="wk-row">
          <button v-if="canEdit" type="button" class="wk-btn wk-btn-secondary" @click="editing = !editing">{{ editing ? 'Đóng' : 'Chỉnh sửa' }}</button>
          <button v-if="canEdit" type="button" class="wk-btn wk-btn-secondary" @click="toggleBlocked">{{ issue.blocked ? 'Bỏ chặn' : 'Đánh dấu Blocked' }}</button>
          <button v-if="canDelete" type="button" class="wk-btn wk-btn-danger" @click="remove">Xóa</button>
        </div>
      </div>
      <p v-if="error" class="wk-error-line">{{ error }}</p>

      <div class="wk-two">
        <div class="wk-col">
          <IssueEditForm v-if="editing" :key="issue.updatedAt" :issue="issue" @saved="(editing = false), run(async () => {})" @cancel="editing = false" />
          <section v-else class="wk-card wk-stack">
            <h2>Mô tả</h2>
            <p class="wk-prewrap"><template v-if="issue.description">{{ issue.description }}</template><span v-else class="wk-muted">Chưa có mô tả.</span></p>
            <template v-if="issue.acceptanceCriteria || issue.type === 'USER_STORY'">
              <h2>Tiêu chí chấp nhận</h2>
              <p class="wk-prewrap"><template v-if="issue.acceptanceCriteria">{{ issue.acceptanceCriteria }}</template><span v-else class="wk-muted">Chưa có tiêu chí chấp nhận.</span></p>
            </template>
          </section>

          <IssueRuns :issue="issue" :can-edit="canEdit" />

          <section v-if="childTypes.length || children.length" class="wk-card wk-stack">
            <h2>Công việc con <span v-if="children.length" class="wk-muted wk-small">({{ childDone }}/{{ children.length }} hoàn thành)</span></h2>
            <div v-if="children.length" class="wk-progress"><div :style="{ width: `${(childDone / children.length) * 100}%` }" /></div>
            <ul class="wk-list">
              <li v-for="c in children" :key="c.id" class="wk-issue">
                <div class="wk-issue-title" style="flex: 1">
                  <span class="wk-key">{{ c.key }}</span>
                  <span class="wk-type" :class="`wk-type-${c.type.toLowerCase()}`">{{ TYPE_LABELS[c.type] }}</span>
                  <router-link :to="issueLink(c.id)">{{ c.title }}</router-link>
                </div>
                <span class="wk-badge" :class="`wk-status-${c.status.toLowerCase()}`">{{ workflow.names[c.status] }}</span>
              </li>
            </ul>
            <form v-if="canEdit && childTypes.length" class="wk-row" @submit.prevent="addChild">
              <select v-model="child.type" aria-label="Loại"><option v-for="t in childTypes" :key="t" :value="t">{{ TYPE_LABELS[t] }}</option></select>
              <input v-model="child.title" type="text" placeholder="Thêm công việc con…" maxlength="255" aria-label="Tiêu đề" style="flex: 1" />
              <button type="submit" class="wk-btn" :disabled="!child.title.trim()">Thêm</button>
            </form>
          </section>

          <section class="wk-card wk-stack">
            <h2>Checklist <span v-if="detail.checklist.length" class="wk-muted wk-small">({{ detail.checklist.filter((x) => x.done).length }}/{{ detail.checklist.length }})</span></h2>
            <div v-for="item in detail.checklist" :key="item.id" class="wk-between">
              <label class="wk-check" style="color: var(--text)"><input type="checkbox" :checked="item.done" :disabled="!canEdit" @change="toggleItem(item, $event.target.checked)" /> {{ item.text }}</label>
              <button v-if="canEdit" type="button" class="wk-link" @click="removeItem(item)">Xóa</button>
            </div>
            <p v-if="!detail.checklist.length" class="wk-muted wk-small">Chưa có mục nào.</p>
            <form v-if="canEdit" class="wk-row" @submit.prevent="addItem">
              <input v-model="newItem" type="text" placeholder="Thêm mục checklist…" maxlength="255" aria-label="Mục checklist" style="flex: 1" />
              <button type="submit" class="wk-btn wk-btn-secondary" :disabled="!newItem.trim()">Thêm</button>
            </form>
          </section>

          <IssueComments :issue-id="issue.id" :can-comment="canComment" :can-moderate="canModerate" />
        </div>

        <div class="wk-col">
          <RequirementPanel :issue="issue" :can-edit="canEdit" @changed="run(async () => {})" />
          <section class="wk-card wk-stack">
            <h2>Chi tiết</h2>
            <dl class="wk-facts">
              <dt>Trạng thái</dt>
              <dd>
                <select v-if="canEdit" :value="issue.status" aria-label="Trạng thái" @change="setStatus($event.target.value)">
                  <option v-for="s in workflow.enabled" :key="s" :value="s">{{ workflow.names[s] }}</option>
                </select>
                <template v-else>{{ workflow.names[issue.status] }}</template>
                <span v-if="issue.blocked" class="wk-chip wk-blocked" :title="issue.blockedReason || ''">Blocked</span>
              </dd>
              <dt>Người phụ trách</dt>
              <dd>
                <select v-if="canEdit" :value="issue.assignee?.id ?? ''" aria-label="Người phụ trách" @change="assign($event.target.value)">
                  <option value="">Chưa giao</option>
                  <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
                </select>
                <template v-else>{{ issue.assignee?.fullName ?? 'Chưa giao' }}</template>
              </dd>
              <dt>Sprint</dt><dd>{{ issue.sprint ? issue.sprint.name : 'Chưa vào Sprint' }}</dd>
              <dt>Người báo cáo</dt><dd>{{ issue.reporter.fullName }}</dd>
              <dt>Độ ưu tiên</dt><dd :class="`wk-priority-${issue.priority.toLowerCase()}`">{{ PRIORITY_LABELS[issue.priority] }}</dd>
              <dt>Làm rõ</dt><dd>{{ REFINEMENT_LABELS[issue.refinement] }}</dd>
              <dt>Story Points</dt><dd>{{ issue.storyPoints ?? '—' }}</dd>
              <dt>Ước lượng ban đầu</dt><dd>{{ formatMinutes(issue.originalEstimateMinutes) }}</dd>
              <dt>Còn lại</dt><dd>{{ formatMinutes(issue.remainingEstimateMinutes) }}</dd>
              <dt>Bắt đầu</dt><dd>{{ formatDay(issue.startDate) }}</dd>
              <dt>Hạn</dt><dd>{{ formatDay(issue.dueDate) }}</dd>
              <dt>Epic</dt>
              <dd><router-link v-if="issue.epic" :to="issueLink(issue.epic.id)">{{ issue.epic.key }} {{ issue.epic.title }}</router-link><template v-else>—</template></dd>
              <dt>Nhãn</dt>
              <dd><span v-for="l in issue.labels" :key="l" class="wk-chip">{{ l }}</span><template v-if="!issue.labels.length">—</template></dd>
              <dt>Tạo lúc</dt><dd>{{ formatDateTime(issue.createdAt) }}</dd>
              <dt>Cập nhật</dt><dd>{{ formatDateTime(issue.updatedAt) }}</dd>
            </dl>
          </section>

          <RelatedDocuments target-type="ISSUE" :target-id="issue.id" />
          <section class="wk-card wk-stack">
            <h2>Lịch sử thay đổi</h2>
            <ul class="wk-list wk-history">
              <li v-for="e in history ?? []" :key="e.id">
                <strong>{{ e.actor.fullName }}</strong>
                <template v-if="e.kind === 'CREATED'"> đã tạo công việc</template>
                <template v-else>
                  đã đổi {{ FIELD_LABELS[e.field ?? ''] ?? e.field }}<template v-if="!(e.oldValue === null && e.newValue === null)">
                    từ “{{ historyValue(e.field, e.oldValue, workflow.names) }}” sang “{{ historyValue(e.field, e.newValue, workflow.names) }}”</template>
                </template>
                <span class="wk-muted"> · {{ formatDateTime(e.createdAt) }}</span>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
