<script setup>
import { computed, reactive, ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import {
  ALLOWED_PARENTS, hoursToMinutes, ISSUE_PRIORITIES, ISSUE_TYPES, minutesToHours, PRIORITY_LABELS, REFINEMENT_LABELS, REFINEMENTS, TYPE_LABELS,
} from './labels'

const props = defineProps({ issue: { type: Object, required: true } })
const emit = defineEmits(['saved', 'cancel'])
const i = props.issue

const f = reactive({
  type: i.type,
  title: i.title,
  description: i.description ?? '',
  priority: i.priority,
  refinement: i.refinement,
  parentId: i.parent?.id ?? '',
  points: i.storyPoints?.toString() ?? '',
  original: minutesToHours(i.originalEstimateMinutes),
  remaining: minutesToHours(i.remainingEstimateMinutes),
  startDate: i.startDate ?? '',
  dueDate: i.dueDate ?? '',
  criteria: i.acceptanceCriteria ?? '',
  labels: i.labels.join(', '),
})
const error = ref(null)
const busy = ref(false)

const parentTypes = computed(() => ALLOWED_PARENTS[f.type])
const parentsPath = computed(() =>
  parentTypes.value.length ? `/api/projects/${i.projectId}/issues?${parentTypes.value.map((t) => `type=${t}`).join('&')}&size=200` : null,
)
const { data: parents } = useResource(parentsPath)

async function save() {
  busy.value = true
  error.value = null
  try {
    await wh(`/api/issues/${i.id}`, {
      method: 'PUT',
      body: {
        type: f.type,
        title: f.title,
        description: f.description,
        priority: f.priority,
        refinement: f.refinement,
        parentId: parentTypes.value.length ? f.parentId || null : null,
        storyPoints: f.points === '' ? null : Number(f.points),
        originalEstimateMinutes: hoursToMinutes(f.original),
        remainingEstimateMinutes: hoursToMinutes(f.remaining),
        startDate: f.startDate || null,
        dueDate: f.dueDate || null,
        acceptanceCriteria: f.criteria,
        labels: f.labels.split(',').map((l) => l.trim()).filter(Boolean),
      },
    })
    emit('saved')
  } catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<template>
  <form class="wk-card wk-stack" @submit.prevent="save">
    <h2>Chỉnh sửa công việc</h2>
    <div class="wk-row">
      <label class="wk-field" style="flex: 0 0 160px">
        <span>Loại</span>
        <select v-model="f.type"><option v-for="t in ISSUE_TYPES" :key="t" :value="t">{{ TYPE_LABELS[t] }}</option></select>
      </label>
      <label class="wk-field"><span>Tiêu đề</span><input v-model="f.title" type="text" required maxlength="255" /></label>
    </div>
    <label class="wk-field"><span>Mô tả</span><textarea v-model="f.description" maxlength="10000" /></label>
    <label class="wk-field"><span>Tiêu chí chấp nhận</span><textarea v-model="f.criteria" maxlength="10000" /></label>
    <div class="wk-row">
      <label class="wk-field">
        <span>Độ ưu tiên</span>
        <select v-model="f.priority"><option v-for="p in ISSUE_PRIORITIES" :key="p" :value="p">{{ PRIORITY_LABELS[p] }}</option></select>
      </label>
      <label class="wk-field">
        <span>Làm rõ</span>
        <select v-model="f.refinement"><option v-for="r in REFINEMENTS" :key="r" :value="r">{{ REFINEMENT_LABELS[r] }}</option></select>
      </label>
      <label class="wk-field"><span>Story Points</span><input v-model="f.points" type="number" min="0" max="100" step="1" /></label>
    </div>
    <label v-if="parentTypes.length" class="wk-field">
      <span>Công việc cha {{ f.type === 'SUB_TASK' ? '(bắt buộc)' : '(không bắt buộc)' }}</span>
      <select v-model="f.parentId" :required="f.type === 'SUB_TASK'">
        <option value="">{{ f.type === 'SUB_TASK' ? 'Chọn công việc cha…' : 'Không có' }}</option>
        <option v-for="p in parents?.items ?? []" :key="p.id" :value="p.id">{{ p.key }} · {{ p.title }} ({{ TYPE_LABELS[p.type] }})</option>
      </select>
    </label>
    <div class="wk-row">
      <label class="wk-field"><span>Ước lượng ban đầu (giờ)</span><input v-model="f.original" type="number" min="0" step="0.25" /></label>
      <label class="wk-field"><span>Còn lại (giờ)</span><input v-model="f.remaining" type="number" min="0" step="0.25" /></label>
    </div>
    <div class="wk-row">
      <label class="wk-field"><span>Bắt đầu</span><input v-model="f.startDate" type="date" /></label>
      <label class="wk-field"><span>Hạn hoàn thành</span><input v-model="f.dueDate" type="date" :min="f.startDate || undefined" /></label>
    </div>
    <label class="wk-field"><span>Nhãn (cách nhau bằng dấu phẩy, tối đa 10)</span><input v-model="f.labels" type="text" /></label>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <div class="wk-row">
      <button type="submit" class="wk-btn" :disabled="busy">Lưu thay đổi</button>
      <button type="button" class="wk-btn wk-btn-secondary" @click="emit('cancel')">Hủy</button>
    </div>
  </form>
</template>
