<script setup>
import { onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'

/** Mức dùng AI tháng này của chính mình và hạn mức của nhóm (`GET /api/ai/me/usage`). */
const data = ref(null)
const error = ref(null)
onMounted(async () => {
  try {
    const { data: r } = await axiosClient.get('/api/ai/me/usage')
    data.value = r?.data ?? null
  } catch {
    error.value = 'Không tải được mức dùng AI'
  }
})
const fmt = (n) => (n ?? 0).toLocaleString('vi-VN')
const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`
const pct = (r) => Math.min(100, Math.round((r ?? 0) * 100))
function lines(m) {
  const out = []
  if (m.limitTokens) out.push(`${fmt(m.tokens)}/${fmt(m.limitTokens)} token`)
  if (m.limitCostUsd) out.push(`${usd(m.costUsd)}/${usd(m.limitCostUsd)}`)
  if (m.limitRuns) out.push(`${fmt(m.runs)}/${fmt(m.limitRuns)} lượt agent`)
  return out.join(' · ')
}
const hasLimit = (m) => !!m && !!(m.limitTokens || m.limitCostUsd || m.limitRuns)
const PERIOD = { day: 'Hôm nay', week: 'Tuần này', month: 'Tháng này' }
const METRIC = { calls: ['lệnh gọi', (u) => u.calls], tokens: ['token', (u) => u.tokens], cost_usd: ['USD', (u) => u.costUsd], runs: ['task giao AI', (u) => u.runs] }
/** Dòng giới hạn riêng của tài khoản theo kỳ: "Hôm nay: 2/5 task giao AI · 1.200/10.000 token". */
function personalLines(p) {
  if (!p) return []
  return Object.entries(PERIOD).flatMap(([k, label]) => {
    const lim = p.limits?.[k] ?? {}
    const parts = Object.entries(METRIC).filter(([m]) => lim[m] != null).map(([m, [name, get]]) => {
      const used = get(p.used[k])
      return { text: `${m === 'cost_usd' ? usd(used) : fmt(used)}/${m === 'cost_usd' ? usd(lim[m]) : fmt(lim[m])} ${m === 'cost_usd' ? '' : name}`.trim(), over: used >= lim[m] }
    })
    return parts.length ? [{ label, parts }] : []
  })
}
</script>

<template>
  <div class="ai-usage">
    <h3>Mức dùng AI tháng {{ data?.month?.split('-').reverse().join('/') ?? '' }}</h3>
    <p v-if="error" class="muted">{{ error }}</p>
    <p v-else-if="!data" class="muted">Đang tải…</p>
    <template v-else>
      <p class="sum">{{ fmt(data.used.tokens) }} token · {{ usd(data.used.costUsd) }} · {{ fmt(data.used.runs) }} lượt agent</p>
      <template v-for="(m, label) in { 'Hạn mức của bạn': data.user, 'Hạn mức cả nhóm': data.groupMeter }" :key="label">
        <div v-if="hasLimit(m)" class="meter" :class="{ warn: m.ratio >= 0.8, over: m.ratio >= 1 }">
          <span class="label">{{ label }} ({{ pct(m.ratio) }}%)</span>
          <span class="bar"><span :style="{ width: `${pct(m.ratio)}%` }"></span></span>
          <span class="muted">{{ lines(m) }}</span>
        </div>
      </template>
      <div v-if="data.personal && (!data.personal.aiEnabled || data.personal.projectScope === 'list' || personalLines(data.personal).length)" class="meter">
        <span class="label">Giới hạn riêng của tài khoản (do quản trị viên đặt)</span>
        <span v-if="!data.personal.aiEnabled" class="muted over-text">AI đang bị tắt cho tài khoản của bạn.</span>
        <span v-if="data.personal.projectScope === 'list'" class="muted">Chỉ dùng AI trong {{ data.personal.projectCount }} dự án được cho phép.</span>
        <span v-for="l in personalLines(data.personal)" :key="l.label" class="muted">
          {{ l.label }}: <template v-for="(p, i) in l.parts" :key="i"><span :class="{ 'over-text': p.over }">{{ p.text }}</span><template v-if="i < l.parts.length - 1"> · </template></template>
        </span>
      </div>
      <p v-if="data.group" class="muted">
        Nhóm {{ data.group.name }}<template v-if="hasLimit(data.user) || hasLimit(data.groupMeter)">; vượt hạn mức thì
        {{ data.onExceed === 'warn' ? 'chỉ cảnh báo' : 'các lệnh gọi AI mới bị chặn tới đầu tháng sau' }}</template>.
      </p>
      <p v-else class="muted">Chưa thuộc nhóm tài nguyên nào, không có hạn mức.</p>
    </template>
  </div>
</template>

<style scoped>
.ai-usage { display: flex; flex-direction: column; gap: 8px; margin-bottom: 24px; }
.ai-usage h3 { margin: 0; font-size: 15px; color: var(--text); }
.ai-usage p { margin: 0; font-size: 13px; }
.sum { color: var(--text); }
.muted { color: var(--muted); font-size: 12px; }
.meter { display: flex; flex-direction: column; gap: 4px; }
.label { font-size: 12px; color: var(--text); }
.bar { display: block; height: 6px; max-width: 360px; background: var(--sunken); border-radius: 3px; overflow: hidden; }
.bar span { display: block; height: 100%; background: var(--ink); }
.meter.over .bar span { background: var(--danger); }
.meter.over .label { color: var(--danger); }
.over-text { color: var(--danger); }
</style>
