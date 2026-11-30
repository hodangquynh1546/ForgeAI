<script setup>
import { computed, ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDay, GOAL_OUTCOME_LABELS } from './labels'

/** Hoàn thành Sprint: đánh giá mục tiêu và chọn nơi chuyển công việc chưa xong. */
const props = defineProps({ sprint: { type: Object, required: true }, unfinished: { type: Number, required: true } })
const emit = defineEmits(['done'])
const { whId } = useWork()

const open = ref(false)
const { data: future } = useResource(computed(() => (open.value && whId.value ? `/api/projects/${whId.value}/sprints?status=FUTURE` : null)))
const outcome = ref('ACHIEVED')
const note = ref('')
const destination = ref('BACKLOG')
const nextId = ref('')
const error = ref(null)

async function submit() {
  error.value = null
  try {
    await wh(`/api/sprints/${props.sprint.id}/complete`, {
      method: 'POST',
      body: { goalOutcome: outcome.value, goalNote: note.value, unfinishedTo: destination.value, nextSprintId: destination.value === 'NEXT_SPRINT' ? nextId.value : null },
    })
    emit('done')
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <section class="wk-card wk-stack">
    <div class="wk-between">
      <h2>Hoàn thành Sprint</h2>
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="open = !open">{{ open ? 'Đóng' : 'Hoàn thành Sprint…' }}</button>
    </div>
    <form v-if="open" class="wk-stack" @submit.prevent="submit">
      <p class="wk-muted wk-small wk-prewrap">Chỉ công việc ở trạng thái Hoàn thành mới được tính là xong. Mục tiêu Sprint do team đánh giá, không tự suy ra từ số công việc.</p>
      <fieldset class="wk-stack" style="border: none; padding: 0; margin: 0">
        <legend class="wk-small wk-muted">Mục tiêu Sprint có đạt không?</legend>
        <label v-for="(label, value) in GOAL_OUTCOME_LABELS" :key="value" class="wk-check" style="color: var(--text)">
          <input v-model="outcome" type="radio" name="outcome" :value="value" /> {{ label }}
        </label>
      </fieldset>
      <label class="wk-field"><span>Ghi chú (không bắt buộc)</span><textarea v-model="note" rows="2" maxlength="1000" style="min-height: 56px" /></label>
      <template v-if="unfinished > 0">
        <label class="wk-field">
          <span>{{ unfinished }} công việc chưa xong sẽ…</span>
          <select v-model="destination">
            <option value="BACKLOG">Quay về Backlog</option>
            <option value="NEXT_SPRINT" :disabled="!future?.length">Chuyển sang Sprint kế tiếp</option>
          </select>
        </label>
        <label v-if="destination === 'NEXT_SPRINT'" class="wk-field">
          <span>Sprint kế tiếp</span>
          <select v-model="nextId" required>
            <option value="">Chọn Sprint…</option>
            <option v-for="s in future ?? []" :key="s.id" :value="s.id">{{ s.name }} ({{ formatDay(s.startDate) }})</option>
          </select>
        </label>
      </template>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <div><button type="submit" class="wk-btn">Hoàn thành Sprint</button></div>
    </form>
  </section>
</template>
