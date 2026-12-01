<script setup>
import { ref, watch } from 'vue'
import { wh } from './client'
import { PRIORITY_LABELS, TYPE_LABELS } from './labels'
import { useWork } from './context'
import InlineControls from './InlineControls.vue'
import WkAvatar from './WkAvatar.vue'

defineOptions({ name: 'IssueRow' })

/**
 * Một dòng công việc; có việc con thì bấm ▸ để mở (Epic > Feature > Story > Sub-task), việc con tải từ trang chi tiết.
 * `draggable` chỉ bật ở danh sách gốc khi không lọc (thứ tự backlog là thứ tự của toàn bộ danh sách).
 */
const props = defineProps({
  issue: { type: Object, required: true },
  draggable: { type: Boolean, default: false },
  nested: { type: Boolean, default: false },
})
const emit = defineEmits(['changed', 'error', 'move'])
const { can, workflow, issueLink, tick } = useWork()

const open = ref(false)
const children = ref(null)
const over = ref(false)

async function loadChildren() {
  if (!open.value) return
  try {
    children.value = (await wh(`/api/issues/${props.issue.id}`)).children
  } catch {
    children.value = []
  }
}
watch([open, () => props.issue.childCount, tick], loadChildren)

function dragStart(e) {
  e.dataTransfer.setData('text/plain', props.issue.id)
  e.dataTransfer.effectAllowed = 'move'
}
function drop(e) {
  over.value = false
  if (!props.draggable) return
  e.preventDefault()
  emit('move', e.dataTransfer.getData('text/plain'), props.issue.id)
}
</script>

<template>
  <li
    class="wk-issue"
    :class="{ 'drop-target': over }"
    @dragover="draggable && ($event.preventDefault(), (over = true))"
    @dragleave="over = false"
    @drop="drop"
  >
    <button v-if="issue.childCount > 0" type="button" class="wk-toggle" :aria-expanded="open" :aria-label="open ? 'Thu gọn việc con' : 'Mở rộng việc con'" @click="open = !open">
      {{ open ? '▾' : '▸' }}
    </button>
    <span v-else class="wk-toggle" aria-hidden="true" />
    <span v-if="draggable" class="wk-drag" draggable="true" title="Kéo để sắp xếp" @dragstart="dragStart">⠿</span>
    <div class="wk-issue-main">
      <div class="wk-issue-title">
        <span class="wk-key">{{ issue.key }}</span>
        <span class="wk-type" :class="`wk-type-${issue.type.toLowerCase()}`">{{ TYPE_LABELS[issue.type] }}</span>
        <router-link :to="issueLink(issue.id)">{{ issue.title }}</router-link>
        <span v-if="nested && issue.spec?.change" class="wk-chip wk-req-changed">Yêu cầu đổi</span>
      </div>
      <div v-if="!nested" class="wk-issue-meta">
        <span v-if="issue.blocked" class="wk-chip wk-blocked" :title="issue.blockedReason || ''">Blocked</span>
        <span v-if="issue.spec?.change" class="wk-chip wk-req-changed" :title="`Yêu cầu đã thay đổi: ${issue.spec.change.fromVersion ?? '(chưa ghi)'} → ${issue.spec.change.toVersion}`">Yêu cầu đổi</span>
        <span v-if="issue.sprint && issue.sprint.status !== 'COMPLETED'" class="wk-chip">{{ issue.sprint.name }}</span>
        <span v-if="issue.epic && issue.type !== 'EPIC'">Epic: {{ issue.epic.title }}</span>
        <span v-if="issue.parent && issue.parent.id !== issue.epic?.id">Thuộc {{ issue.parent.key }}</span>
        <span v-if="issue.childCount > 0">{{ issue.childDoneCount }}/{{ issue.childCount }} việc con xong</span>
        <span v-for="l in issue.labels" :key="l" class="wk-chip">{{ l }}</span>
      </div>
    </div>
    <span class="wk-points" title="Story Points">{{ issue.storyPoints ?? '–' }}</span>
    <InlineControls v-if="can('EDIT_ISSUES')" :issue="issue" @done="emit('changed')" @error="emit('error', $event)" />
    <template v-else>
      <span :class="`wk-priority-${issue.priority.toLowerCase()}`">{{ PRIORITY_LABELS[issue.priority] }}</span>
      <span class="wk-badge" :class="`wk-status-${issue.status.toLowerCase()}`">{{ workflow.names[issue.status] }}</span>
      <WkAvatar :user="issue.assignee" />
    </template>
  </li>
  <li v-if="open" class="wk-children">
    <p v-if="children === null" class="wk-muted wk-small wk-loading-children">Đang tải…</p>
    <ul v-else class="wk-sub">
      <IssueRow v-for="c in children" :key="c.id" :issue="c" nested @changed="emit('changed')" @error="emit('error', $event)" />
    </ul>
  </li>
</template>
