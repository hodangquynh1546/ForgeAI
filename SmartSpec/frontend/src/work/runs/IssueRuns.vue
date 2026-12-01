<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import RunDetail from './RunDetail.vue'
import { isActive, runError } from './labels'

/**
 * Khung "AI làm task này" ở trang công việc: giao task cho AI coding agent (`POST /api/ai-runs/projects/:id`), xem lượt
 * chạy mới nhất và các lượt trước. Agent chạy trên máy người giao (VS Code, extension ForgeAI), đẩy nhánh và mở PR ở
 * kho GitHub đã liên kết. Lượt đang chạy được tải lại mỗi 5 giây.
 */
const props = defineProps({
  issue: { type: Object, required: true },
  canEdit: { type: Boolean, default: false },
})
const { ssId } = useWork()

const runs = ref(null)
const repo = ref(undefined) // undefined = chưa tải; null = chưa liên kết
const loadError = ref(null)
async function load() {
  try {
    const [r, g] = await Promise.all([
      axiosClient.get(`/api/ai-runs/projects/${ssId.value}`, { params: { issueId: props.issue.id, limit: 20 } }),
      repo.value === undefined ? axiosClient.get(`/api/github/projects/${ssId.value}`).catch(() => null) : null,
    ])
    runs.value = Array.isArray(r.data?.data) ? r.data.data : []
    if (g) repo.value = g.data?.data?.repo ?? null
    loadError.value = null
  } catch (e) {
    loadError.value = runError(e, 'Không tải được lượt chạy AI')
    runs.value ??= []
  }
}
watch(() => props.issue.id, () => { runs.value = null; load() }, { immediate: true })

const latest = computed(() => runs.value?.[0] ?? null)
const older = computed(() => runs.value?.slice(1) ?? [])
const active = computed(() => !!latest.value && isActive(latest.value.status))

let timer = null
watch(active, (on) => {
  clearInterval(timer)
  if (on) timer = setInterval(() => document.visibilityState === 'visible' && load(), 5000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(timer))

// ---- giao cho AI
const opening = ref(false)
const instructions = ref('')
const budget = ref('')
const busy = ref(false)
const error = ref(null)
async function start() {
  busy.value = true
  error.value = null
  try {
    await axiosClient.post(`/api/ai-runs/projects/${ssId.value}`, {
      issueId: props.issue.id, instructions: instructions.value || undefined, budgetUsd: budget.value || undefined,
    })
    opening.value = false
    instructions.value = ''
    budget.value = ''
    await load()
  } catch (e) {
    error.value = runError(e, 'Không giao được cho AI')
  } finally {
    busy.value = false
  }
}
const canStart = computed(() => props.canEdit && props.issue.status !== 'DONE' && !active.value && props.issue.type !== 'EPIC')
</script>

<template>
  <section class="wk-card wk-stack">
    <div class="wk-between">
      <h2>AI làm task này</h2>
      <button v-if="canStart && !opening" type="button" class="wk-btn wk-btn-small" :disabled="repo === null" @click="opening = true">Giao cho AI</button>
    </div>
    <p v-if="repo === null" class="wk-small wk-muted">
      Dự án chưa liên kết kho GitHub. Chủ dự án liên kết ở
      <router-link :to="`/project/${ssId}/work/settings`">Cài đặt</router-link>.
    </p>

    <form v-if="opening" class="wk-stack ir-form" @submit.prevent="start">
      <p class="wk-small wk-muted wk-prewrap">
        AI đọc task, use case và tài liệu thiết kế, sửa code trên nhánh mới, chạy test rồi mở PR vào {{ repo?.full_name }}.
        Việc chạy trên máy của bạn: mở VS Code có extension ForgeAI và đăng nhập. AI không merge và không đặt task Hoàn thành.
      </p>
      <label class="wk-small">Hướng dẫn thêm (tuỳ chọn)
        <textarea v-model="instructions" rows="3" maxlength="20000" placeholder="Ví dụ: dùng lại component LoginForm; viết test cho API" />
      </label>
      <label class="wk-small">Ngân sách tối đa (USD, tuỳ chọn)
        <input v-model="budget" type="number" min="0.1" max="100" step="0.1" placeholder="Theo hạn mức nhóm" />
      </label>
      <div class="wk-row">
        <button type="submit" class="wk-btn" :disabled="busy">{{ busy ? 'Đang giao…' : 'Giao cho AI' }}</button>
        <button type="button" class="wk-btn wk-btn-secondary" :disabled="busy" @click="opening = false">Huỷ</button>
      </div>
    </form>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <p v-if="loadError" class="wk-error-line">{{ loadError }}</p>

    <p v-if="runs === null" class="wk-small wk-muted">Đang tải…</p>
    <p v-else-if="!runs.length && !opening" class="wk-small wk-muted">Chưa giao cho AI lần nào.</p>
    <RunDetail v-if="latest" :run="latest" @changed="load" />
    <details v-if="older.length" class="wk-small">
      <summary>{{ older.length }} lượt trước</summary>
      <div class="wk-stack ir-older">
        <RunDetail v-for="r in older" :key="r.id" :run="r" @changed="load" />
      </div>
    </details>
  </section>
</template>

<style scoped>
.ir-form label { display: flex; flex-direction: column; gap: 4px; color: var(--muted); }
.ir-form textarea, .ir-form input { font: inherit; font-size: 13px; }
.ir-older { margin-top: 8px; }
</style>
