<script setup>
import { computed, ref, watch } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { REFINEMENT_LABELS } from './labels'

/** Công việc chưa vào Sprint nào, để chọn đưa vào Sprint này. */
const props = defineProps({ sprintId: { type: String, required: true } })
const emit = defineEmits(['added'])
const { whId, tick } = useWork()

const q = ref('')
const debounced = ref('')
let timer = null
watch(q, (v) => {
  clearTimeout(timer)
  timer = setTimeout(() => (debounced.value = v), 300)
})
const TYPES = ['FEATURE', 'USER_STORY', 'TASK', 'SUB_TASK', 'BUG', 'SPIKE']
const STATUSES = ['TO_DO', 'IN_PROGRESS', 'CODE_REVIEW', 'TESTING']
const path = computed(() =>
  whId.value
    ? `/api/projects/${whId.value}/issues?unplanned=true&size=200&` +
      [...TYPES.map((t) => `type=${t}`), ...STATUSES.map((s) => `status=${s}`)].join('&') +
      (debounced.value.trim() ? `&q=${encodeURIComponent(debounced.value.trim())}` : '')
    : null,
)
const { data, reload } = useResource(path)
watch(tick, reload)

const selected = ref(new Set())
const includeChildren = ref(true)
const error = ref(null)
function toggle(id) {
  const next = new Set(selected.value)
  next.has(id) ? next.delete(id) : next.add(id)
  selected.value = next
}
async function add() {
  error.value = null
  try {
    await wh(`/api/sprints/${props.sprintId}/issues`, { method: 'POST', body: { issueIds: [...selected.value], includeChildren: includeChildren.value } })
    selected.value = new Set()
    reload()
    emit('added')
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <section class="wk-card wk-stack">
    <h2>Backlog chưa lên kế hoạch</h2>
    <input v-model="q" type="search" placeholder="Tìm theo tiêu đề hoặc mã…" aria-label="Tìm kiếm" />
    <label class="wk-check"><input v-model="includeChildren" type="checkbox" /> Thêm cả công việc con chưa xong</label>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <p v-if="data?.items.length === 0" class="wk-muted">Không còn công việc nào để thêm.</p>
    <ul class="wk-list" style="max-height: 420px; overflow-y: auto">
      <li v-for="issue in data?.items ?? []" :key="issue.id" class="wk-issue">
        <label class="wk-check" style="flex: 1; color: var(--text)">
          <input type="checkbox" :checked="selected.has(issue.id)" @change="toggle(issue.id)" />
          <span><span class="wk-key">{{ issue.key }}</span> {{ issue.title }} <span class="wk-muted wk-small">· {{ REFINEMENT_LABELS[issue.refinement] }}</span></span>
        </label>
        <span class="wk-points">{{ issue.storyPoints ?? '–' }}</span>
      </li>
    </ul>
    <div>
      <button type="button" class="wk-btn" :disabled="selected.size === 0" @click="add">Thêm {{ selected.size > 0 ? `${selected.size} ` : '' }}vào Sprint</button>
    </div>
  </section>
</template>
