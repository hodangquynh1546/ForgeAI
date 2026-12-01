<script setup>
import { computed, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Mức dùng AI qua Cổng AI (`GET /api/ai/admin/usage`, chỉ ADMIN): số lệnh gọi, token, chi phí USD theo người dùng,
 * dự án, task, nhóm tài nguyên, model, tính năng hoặc ngày; kèm cảnh báo (`/api/ai/admin/alerts`). Lệnh gọi cũ trước
 * Cổng AI không có người/dự án nên rơi vào "(không rõ)".
 */
const BY = [
  { value: 'user', label: 'Người dùng' },
  { value: 'project', label: 'Dự án' },
  { value: 'task', label: 'Task' },
  { value: 'group', label: 'Nhóm' },
  { value: 'model', label: 'Model' },
  { value: 'feature', label: 'Tính năng' },
  { value: 'day', label: 'Ngày' },
]
const RANGES = [
  { value: 'month', label: 'Tháng này' },
  { value: 7, label: '7 ngày' },
  { value: 30, label: '30 ngày' },
  { value: 90, label: '90 ngày' },
]
const FEATURES = {
  spec_analysis: 'Phân tích đặc tả', ai_copilot: 'AI Copilot', ai_task_breakdown: 'AI chia task',
  ai_sprint_planning: 'AI lập sprint', agent: 'Agent viết code',
}
const by = ref('user')
const range = ref('month')
const rows = ref(null)
const error = ref(null)
const alerts = ref([])

async function load() {
  error.value = null
  rows.value = null
  const params = { groupBy: by.value }
  if (range.value !== 'month') params.from = new Date(Date.now() - (range.value - 1) * 86_400_000).toISOString().slice(0, 10)
  try {
    const { data } = await axiosClient.get('/api/ai/admin/usage', { params })
    rows.value = Array.isArray(data?.data) ? data.data : []
  } catch (e) {
    error.value = e.response?.data?.message || 'Không tải được mức dùng AI'
    rows.value = []
  }
}
async function loadAlerts() {
  try {
    const { data } = await axiosClient.get('/api/ai/admin/alerts')
    alerts.value = Array.isArray(data?.data) ? data.data : []
  } catch {
    alerts.value = []
  }
}
watch([by, range], load, { immediate: true })
loadAlerts()
defineExpose({ reload: () => (load(), loadAlerts()) })

const tokens = (r) => r.inputTokens + r.outputTokens
const totals = computed(() =>
  (rows.value ?? []).reduce(
    (t, r) => ({ calls: t.calls + r.calls, failed: t.failed + r.failed, tokens: t.tokens + tokens(r), cost: t.cost + r.costUsd }),
    { calls: 0, failed: 0, tokens: 0, cost: 0 },
  ),
)
const maxCost = computed(() => Math.max(1e-9, ...(rows.value ?? []).map((r) => r.costUsd || tokens(r) / 1e6)))
const barOf = (r) => `${((r.costUsd || tokens(r) / 1e6) / maxCost.value) * 100}%`
const label = (r) => (by.value === 'feature' ? FEATURES[r.key] ?? r.label : r.label)
const unknown = computed(() => ['user', 'project', 'task'].includes(by.value) && (rows.value ?? []).some((r) => !r.key))
const fmt = (n) => (n ?? 0).toLocaleString('vi-VN')
const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: n && n < 1 ? 4 : 2 })}`
</script>

<template>
  <section class="usage">
    <div class="usage-head">
      <h2><span class="material-symbols-outlined">data_usage</span> Mức dùng AI</h2>
      <div class="usage-filters">
        <div class="seg" role="group" aria-label="Xem theo">
          <button v-for="b in BY" :key="b.value" type="button" :class="{ on: by === b.value }" @click="by = b.value">{{ b.label }}</button>
        </div>
        <div class="seg" role="group" aria-label="Khoảng thời gian">
          <button v-for="r in RANGES" :key="r.value" type="button" :class="{ on: range === r.value }" @click="range = r.value">{{ r.label }}</button>
        </div>
      </div>
    </div>

    <ul v-if="alerts.length" class="alerts" aria-label="Cảnh báo Cổng AI">
      <li v-for="(a, i) in alerts" :key="i" :class="a.level">
        <span class="material-symbols-outlined">{{ a.level === 'critical' ? 'error' : 'warning' }}</span>{{ a.message }}
      </li>
    </ul>

    <div class="usage-sum">
      <div><strong>{{ fmt(totals.calls) }}</strong><span>lệnh gọi</span></div>
      <div><strong>{{ fmt(totals.failed) }}</strong><span>thất bại</span></div>
      <div><strong>{{ fmt(totals.tokens) }}</strong><span>token</span></div>
      <div><strong>{{ usd(totals.cost) }}</strong><span>chi phí ước tính</span></div>
    </div>

    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="rows === null" class="muted">Đang tải…</p>
    <p v-else-if="!rows.length" class="muted">Chưa có lệnh gọi AI nào trong khoảng này.</p>
    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{{ BY.find((b) => b.value === by).label }}</th>
            <th class="num">Lệnh gọi</th>
            <th class="num">Thất bại</th>
            <th class="num">Token vào</th>
            <th class="num">Token ra</th>
            <th class="bar-col">Chi phí</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.key ?? 'none'">
            <td><span :class="{ muted: !r.key }">{{ label(r) }}</span></td>
            <td class="num">{{ fmt(r.calls) }}</td>
            <td class="num">{{ fmt(r.failed) }}</td>
            <td class="num">{{ fmt(r.inputTokens) }}</td>
            <td class="num">{{ fmt(r.outputTokens) }}</td>
            <td class="bar-col">
              <span class="bar"><span :style="{ width: barOf(r) }"></span></span>
              {{ usd(r.costUsd) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="unknown" class="muted small note">"(không rõ)" là lệnh gọi trước khi có Cổng AI, chưa ghi người dùng hoặc dự án.</p>
  </section>
</template>

<style scoped>
.usage { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; margin-bottom: 24px; }
.usage-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.usage-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; color: var(--text); }
.usage-filters { display: flex; gap: 8px; flex-wrap: wrap; }
.seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--border); border-radius: var(--radius-sm); overflow: hidden; }
.seg button { height: 30px; padding: 0 10px; font-size: 12px; border: 0; background: var(--surface); color: var(--text); cursor: pointer; }
.seg button + button { border-left: 1px solid var(--border); }
.seg button.on { background: var(--ink); color: var(--ink-text); }
.alerts { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.alerts li { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); color: var(--text); }
.alerts li .material-symbols-outlined { font-size: 18px; }
.alerts li.critical { border-color: var(--danger); color: var(--danger); }
.usage-sum { display: flex; gap: 24px; flex-wrap: wrap; margin-bottom: 12px; }
.usage-sum div { display: flex; align-items: baseline; gap: 6px; }
.usage-sum strong { font-size: 20px; color: var(--text); }
.usage-sum span { font-size: 12px; color: var(--muted); }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th { text-align: left; font-weight: 500; color: var(--muted); font-size: 12px; padding: 6px 8px; border-bottom: 1px solid var(--border); white-space: nowrap; }
td { padding: 8px; border-bottom: 1px solid var(--border); color: var(--text); vertical-align: top; }
.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bar-col { min-width: 160px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.bar { display: inline-block; width: 90px; height: 6px; margin-right: 8px; vertical-align: middle; background: var(--sunken); border-radius: 3px; overflow: hidden; }
.bar span { display: block; height: 100%; background: var(--ink); }
.muted { color: var(--muted); }
.small { font-size: 12px; }
.note { margin: 10px 0 0; }
.err { color: var(--danger); font-size: 13px; }
</style>
