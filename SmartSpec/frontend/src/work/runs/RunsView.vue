<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import RunDetail from './RunDetail.vue'
import { ACTIVE, RUN_STATUS, runError, usd } from './labels'

/** Tab "AI chạy task": mọi lượt chạy AI coding agent của dự án, lọc theo trạng thái; lượt đang chạy tự tải lại. */
const { ssId, issueLink } = useWork()
const FILTERS = [
  { value: '', label: 'Tất cả' },
  { value: 'active', label: 'Đang chạy' },
  { value: 'NEEDS_INFO', label: 'Cần trả lời' },
  { value: 'PR_OPEN', label: 'PR đang mở' },
  { value: 'ERROR', label: 'Lỗi' },
  { value: 'MERGED', label: 'Đã merge' },
]
const filter = ref('')
const runs = ref(null)
const error = ref(null)
async function load() {
  try {
    const { data } = await axiosClient.get(`/api/ai-runs/projects/${ssId.value}`, {
      params: { limit: 100, status: filter.value && filter.value !== 'active' ? filter.value : undefined },
    })
    let rows = Array.isArray(data?.data) ? data.data : []
    if (filter.value === 'active') rows = rows.filter((r) => ACTIVE.includes(r.status))
    runs.value = rows
    error.value = null
  } catch (e) {
    error.value = runError(e, 'Không tải được lượt chạy AI')
    runs.value ??= []
  }
}
watch(filter, () => { runs.value = null; load() }, { immediate: true })

const anyActive = computed(() => (runs.value ?? []).some((r) => ACTIVE.includes(r.status)))
let timer = null
watch(anyActive, (on) => {
  clearInterval(timer)
  if (on) timer = setInterval(() => document.visibilityState === 'visible' && load(), 5000)
}, { immediate: true })
onBeforeUnmount(() => clearInterval(timer))

const totals = computed(() => {
  const rows = runs.value ?? []
  return {
    count: rows.length,
    merged: rows.filter((r) => r.status === 'MERGED').length,
    cost: rows.reduce((t, r) => t + (r.result?.cost_usd ?? 0), 0),
  }
})
const open = ref(null)
</script>

<template>
  <div class="wk-stack">
    <section class="wk-card wk-stack">
      <div class="wk-between">
        <h2>AI chạy task</h2>
        <div class="wk-row rv-filters" role="group" aria-label="Lọc theo trạng thái">
          <button v-for="f in FILTERS" :key="f.value" type="button" class="wk-btn wk-btn-small" :class="{ 'wk-btn-secondary': filter !== f.value }" @click="filter = f.value">{{ f.label }}</button>
        </div>
      </div>
      <p class="wk-small wk-muted wk-prewrap">
        Giao task cho AI ở trang chi tiết của task. Mỗi lượt chạy làm trên một nhánh riêng và mở PR; người review merge trên GitHub.
      </p>
      <p class="wk-small">{{ totals.count }} lượt · {{ totals.merged }} đã merge · chi phí {{ usd(totals.cost) }}</p>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <p v-if="runs === null" class="wk-muted">Đang tải…</p>
      <p v-else-if="!runs.length" class="wk-muted">Chưa có lượt chạy nào.</p>
      <table v-else class="rv-table">
        <thead><tr><th>Task</th><th>Trạng thái</th><th>PR</th><th class="num">Chi phí</th><th></th></tr></thead>
        <tbody>
          <template v-for="r in runs" :key="r.id">
            <tr>
              <td><router-link :to="issueLink(r.task.work_issue_id)"><span class="wk-key">{{ r.task.key }}</span> {{ r.task.title }}</router-link></td>
              <td><span class="wk-chip" :class="{ 'wk-req-changed': ['NEEDS_INFO', 'ERROR'].includes(r.status) }">{{ RUN_STATUS[r.status]?.label ?? r.status }}</span></td>
              <td><a v-if="r.pr?.url" :href="r.pr.url" target="_blank" rel="noopener">#{{ r.pr.number }}</a><span v-else class="wk-muted">—</span></td>
              <td class="num">{{ usd(r.result?.cost_usd) }}</td>
              <td><button type="button" class="wk-link" @click="open = open === r.id ? null : r.id">{{ open === r.id ? 'Đóng' : 'Chi tiết' }}</button></td>
            </tr>
            <tr v-if="open === r.id"><td colspan="5"><RunDetail :run="r" @changed="load" /></td></tr>
          </template>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.rv-filters { flex-wrap: wrap; }
.rv-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.rv-table th { text-align: left; font-weight: 500; font-size: 12px; color: var(--muted); padding: 6px; border-bottom: 1px solid var(--border); }
.rv-table td { padding: 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
.num { text-align: right; font-variant-numeric: tabular-nums; }
</style>
