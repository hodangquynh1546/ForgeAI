<script setup>
import { computed, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Lượng dùng AI theo người dùng / dự án / model (`GET /api/stats/usage/breakdown`, chỉ ADMIN). Chưa có hạn mức:
 * hạn mức và chặn khi vượt là việc của AI gateway (Lõi).
 */
const BY = [
  { value: 'user', label: 'Người dùng' },
  { value: 'project', label: 'Dự án' },
  { value: 'model', label: 'Model' },
]
const RANGES = [
  { value: 7, label: '7 ngày' },
  { value: 30, label: '30 ngày' },
  { value: 90, label: '90 ngày' },
  { value: 0, label: 'Tất cả' },
]
const by = ref('user')
const days = ref(30)
const rows = ref(null)
const error = ref(null)

const isoDay = (d) => d.toISOString().slice(0, 10)
async function load() {
  error.value = null
  rows.value = null
  const params = { by: by.value }
  if (days.value) params.dateFrom = isoDay(new Date(Date.now() - (days.value - 1) * 86_400_000))
  try {
    const { data } = await axiosClient.get('/api/stats/usage/breakdown', { params })
    rows.value = Array.isArray(data) ? data : []
  } catch (e) {
    error.value = e.response?.data?.error || e.response?.data?.message || 'Không tải được lượng dùng AI'
    rows.value = []
  }
}
watch([by, days], load, { immediate: true })

const totals = computed(() =>
  (rows.value ?? []).reduce(
    (t, r) => ({ requests: t.requests + r.requests, failed: t.failed + r.failed, tokens: t.tokens + r.totalTokens }),
    { requests: 0, failed: 0, tokens: 0 },
  ),
)
const maxTokens = computed(() => Math.max(1, ...(rows.value ?? []).map((r) => r.totalTokens)))
const unattributed = computed(() => by.value !== 'model' && (rows.value ?? []).some((r) => !r.id))
const fmt = (n) => (n ?? 0).toLocaleString('vi-VN')
const when = (iso) => (iso ? new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—')
</script>

<template>
  <section class="usage">
    <div class="usage-head">
      <h2><span class="material-symbols-outlined">data_usage</span> Lượng dùng AI</h2>
      <div class="usage-filters">
        <div class="seg" role="group" aria-label="Xem theo">
          <button v-for="b in BY" :key="b.value" type="button" :class="{ on: by === b.value }" @click="by = b.value">{{ b.label }}</button>
        </div>
        <div class="seg" role="group" aria-label="Khoảng thời gian">
          <button v-for="r in RANGES" :key="r.value" type="button" :class="{ on: days === r.value }" @click="days = r.value">{{ r.label }}</button>
        </div>
      </div>
    </div>

    <div class="usage-sum">
      <div><strong>{{ fmt(totals.requests) }}</strong><span>lượt gọi</span></div>
      <div><strong>{{ fmt(totals.failed) }}</strong><span>thất bại</span></div>
      <div><strong>{{ fmt(totals.tokens) }}</strong><span>token</span></div>
    </div>

    <p v-if="error" class="err">{{ error }}</p>
    <p v-else-if="rows === null" class="muted">Đang tải…</p>
    <p v-else-if="!rows.length" class="muted">Chưa có lượt gọi AI nào trong khoảng này.</p>
    <div v-else class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>{{ BY.find((b) => b.value === by).label }}</th>
            <th class="num">Lượt gọi</th>
            <th class="num">Thất bại</th>
            <th class="num">Token vào</th>
            <th class="num">Token ra</th>
            <th class="bar-col">Tổng token</th>
            <th class="num">TB phản hồi</th>
            <th>Lần cuối</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id ?? 'none'">
            <td>
              <span :class="{ muted: !r.id }">{{ r.name }}</span>
              <div v-if="r.email" class="muted small">{{ r.email }}</div>
            </td>
            <td class="num">{{ fmt(r.requests) }}</td>
            <td class="num">{{ fmt(r.failed) }}</td>
            <td class="num">{{ fmt(r.promptTokens) }}</td>
            <td class="num">{{ fmt(r.completionTokens) }}</td>
            <td class="bar-col">
              <span class="bar"><span :style="{ width: `${(r.totalTokens / maxTokens) * 100}%` }"></span></span>
              {{ fmt(r.totalTokens) }}
            </td>
            <td class="num">{{ r.avgResponseTime != null ? `${fmt(r.avgResponseTime)} ms` : '—' }}</td>
            <td class="muted small">{{ when(r.lastUsedAt) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="unattributed" class="muted small note">
      "Hệ thống" là các lượt gọi chưa ghi người dùng/dự án. Hạn mức theo người dùng và dự án cần AI gateway ghi đủ thông tin này (việc của Lõi).
    </p>
  </section>
</template>

<style scoped>
.usage { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; margin-bottom: 24px; }
.usage-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
.usage-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; color: var(--text); }
.usage-filters { display: flex; gap: 8px; flex-wrap: wrap; }
.seg { display: inline-flex; border: 1px solid var(--border); border-radius: var(--radius-sm); overflow: hidden; }
.seg button { height: 30px; padding: 0 10px; font-size: 12px; border: 0; background: var(--surface); color: var(--text); cursor: pointer; }
.seg button + button { border-left: 1px solid var(--border); }
.seg button.on { background: var(--ink); color: var(--ink-text); }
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
