<script setup>
import { ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { ISSUE_PRIORITIES, PRIORITY_LABELS } from './labels'
import { useWork } from './context'

/** Độ ưu tiên, trạng thái, người phụ trách sửa ngay trên dòng (không cần mở trang chi tiết). */
const props = defineProps({ issue: { type: Object, required: true } })
const emit = defineEmits(['done', 'error'])
const { members, workflow } = useWork()
const busy = ref(false)

async function run(call) {
  busy.value = true
  try {
    await call()
  } catch (e) {
    emit('error', errorMessage(e))
  } finally {
    busy.value = false
    emit('done')
  }
}

const setStatus = (status) => run(() => wh(`/api/issues/${props.issue.id}/status`, { method: 'PUT', body: { status } }))
const assign = (id) => run(() => wh(`/api/issues/${props.issue.id}/assignee`, { method: 'PUT', body: { assigneeId: id || null } }))
const setPriority = (priority) =>
  run(async () => {
    // endpoint sửa nhận toàn bộ công việc: đọc bản đầy đủ trước để không đổi trường khác
    const d = (await wh(`/api/issues/${props.issue.id}`)).issue
    await wh(`/api/issues/${props.issue.id}`, {
      method: 'PUT',
      body: {
        type: d.type,
        title: d.title,
        description: d.description ?? null,
        priority,
        refinement: d.refinement,
        parentId: d.parent?.id ?? null,
        startDate: d.startDate,
        dueDate: d.dueDate,
        storyPoints: d.storyPoints,
        originalEstimateMinutes: d.originalEstimateMinutes,
        remainingEstimateMinutes: d.remainingEstimateMinutes,
        acceptanceCriteria: d.acceptanceCriteria ?? null,
        labels: d.labels,
      },
    })
  })
</script>

<template>
  <span class="wk-inline">
    <select :value="issue.priority" :disabled="busy" aria-label="Độ ưu tiên" :class="`wk-priority-${issue.priority.toLowerCase()}`" @change="setPriority($event.target.value)">
      <option v-for="p in ISSUE_PRIORITIES" :key="p" :value="p">{{ PRIORITY_LABELS[p] }}</option>
    </select>
    <select :value="issue.status" :disabled="busy" aria-label="Trạng thái" @change="setStatus($event.target.value)">
      <option v-for="s in workflow.enabled" :key="s" :value="s">{{ workflow.names[s] }}</option>
    </select>
    <select :value="issue.assignee?.id ?? ''" :disabled="busy" aria-label="Người phụ trách" @change="assign($event.target.value)">
      <option value="">Chưa giao</option>
      <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
    </select>
  </span>
</template>
