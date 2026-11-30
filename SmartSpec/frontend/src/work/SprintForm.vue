<script setup>
import { reactive, ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useWork } from './context'
import { localIsoDate } from './labels'

/** Tạo Sprint mới (không truyền `sprint`) hoặc sửa Sprint có sẵn. */
const props = defineProps({
  sprint: { type: Object, default: null },
  suggestedName: { type: String, default: 'Sprint 1' },
})
const emit = defineEmits(['saved'])
const { whId, members } = useWork()

const s = props.sprint
const f = reactive({
  name: s?.name ?? props.suggestedName,
  goal: s?.goal ?? '',
  startDate: s?.startDate ?? localIsoDate(),
  endDate: s?.endDate ?? localIsoDate(13),
  facilitatorId: s?.facilitator?.id ?? '',
  capacity: s?.capacityPoints?.toString() ?? '',
})
const error = ref(null)
const busy = ref(false)

async function submit() {
  error.value = null
  busy.value = true
  const body = {
    name: f.name,
    goal: f.goal,
    startDate: f.startDate,
    endDate: f.endDate,
    facilitatorId: f.facilitatorId || null,
    capacityPoints: f.capacity === '' ? null : Number(f.capacity),
  }
  try {
    const saved = s
      ? await wh(`/api/sprints/${s.id}`, { method: 'PUT', body })
      : await wh(`/api/projects/${whId.value}/sprints`, { method: 'POST', body })
    emit('saved', saved)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <form class="wk-stack" @submit.prevent="submit">
    <label class="wk-field"><span>Tên Sprint</span><input v-model="f.name" type="text" required maxlength="100" /></label>
    <label class="wk-field"><span>Mục tiêu Sprint (Sprint Goal)</span><textarea v-model="f.goal" rows="2" maxlength="1000" style="min-height: 56px" /></label>
    <div class="wk-row">
      <label class="wk-field"><span>Bắt đầu</span><input v-model="f.startDate" type="date" required :disabled="sprint?.status === 'ACTIVE'" /></label>
      <label class="wk-field"><span>Kết thúc (tối đa 1 tháng)</span><input v-model="f.endDate" type="date" required :min="f.startDate" /></label>
      <label class="wk-field"><span>Năng lực (Story Points)</span><input v-model="f.capacity" type="number" min="0" /></label>
    </div>
    <label class="wk-field">
      <span>Người điều phối</span>
      <select v-model="f.facilitatorId">
        <option value="">Chưa chọn</option>
        <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
      </select>
    </label>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <div><button type="submit" class="wk-btn" :disabled="busy">{{ sprint ? 'Lưu' : 'Tạo Sprint' }}</button></div>
  </form>
</template>
