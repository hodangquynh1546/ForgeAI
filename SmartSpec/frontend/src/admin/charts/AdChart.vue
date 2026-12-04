<script setup>
import { computed, ref } from 'vue'
import { useWidth } from '@/work/charts/chartUtils'

/**
 * Biểu đồ cột (nhóm hoặc chồng) + đường trên MỘT trục (các chuỗi phải cùng đơn vị). Hỗ trợ giá trị âm (lợi nhuận),
 * rê chuột/phím mũi tên xem từng mốc, chú thích luôn có khi ≥ 2 chuỗi, nút xem dạng bảng. Màu theo vai trò
 * `--viz-1..3` / `--viz-bad` (admin.css, có bậc riêng cho nền tối).
 */
const props = defineProps({
  title: { type: String, required: true },
  note: { type: String, default: '' },
  categories: { type: Array, required: true }, // nhãn trục ngang
  titles: { type: Array, default: null }, // nhãn đầy đủ trong tooltip/bảng (mặc định = categories)
  series: { type: Array, required: true }, // { id, name, values, kind: 'bar'|'line', color: 'viz-1'... }
  stacked: { type: Boolean, default: false },
  format: { type: Function, default: (v) => new Intl.NumberFormat('vi-VN').format(v ?? 0) },
  axisFormat: { type: Function, default: (v) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(v) },
  height: { type: Number, default: 260 },
  integer: { type: Boolean, default: true }, // vạch chia là số nguyên (đếm, tiền VND)
})
const M = { l: 52, r: 12, t: 14, b: 28 }
const { el, width } = useWidth()
const hover = ref(null)
const table = ref(false)

const n = computed(() => props.categories.length)
const w = computed(() => Math.max(0, width.value - M.l - M.r))
const h = computed(() => props.height - M.t - M.b)
const bars = computed(() => props.series.filter((s) => s.kind !== 'line'))
const lines = computed(() => props.series.filter((s) => s.kind === 'line'))
const tipTitle = (i) => (props.titles ?? props.categories)[i]

// Miền giá trị (có âm), làm tròn đẹp, khoảng 4 vạch.
const domain = computed(() => {
  const vals = [0]
  for (let i = 0; i < n.value; i++) {
    if (props.stacked) {
      let pos = 0, neg = 0
      for (const s of bars.value) { const v = s.values[i] ?? 0; v >= 0 ? (pos += v) : (neg += v) }
      vals.push(pos, neg)
    } else bars.value.forEach((s) => vals.push(s.values[i] ?? 0))
    lines.value.forEach((s) => s.values[i] != null && vals.push(s.values[i]))
  }
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const span = hi - lo || 1
  const rough = span / 4
  const pow = 10 ** Math.floor(Math.log10(rough))
  let step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough) ?? rough
  if (props.integer) step = Math.max(1, Math.ceil(step))
  const min = Math.floor(lo / step) * step, max = Math.max(step, Math.ceil(hi / step) * step)
  const ticks = []
  for (let v = min; v <= max + step / 1000; v += step) ticks.push(Math.round(v * 1e6) / 1e6)
  return { min, max, ticks }
})
const y = (v) => M.t + h.value - ((v - domain.value.min) / (domain.value.max - domain.value.min)) * h.value
const slot = computed(() => (n.value ? w.value / n.value : 0))
const cx = (i) => M.l + slot.value * i + slot.value / 2
const groups = computed(() => (props.stacked ? 1 : bars.value.length))
const barW = computed(() => Math.max(3, Math.min(26, (slot.value * 0.64 - 2 * (groups.value - 1)) / Math.max(1, groups.value))))
const bx = (i, j) => cx(i) - (barW.value * groups.value + 2 * (groups.value - 1)) / 2 + (props.stacked ? 0 : j * (barW.value + 2))
const every = computed(() => Math.max(1, Math.ceil(n.value / Math.max(1, Math.floor(w.value / 58)))))

/** Cột: bo 4px ở đầu dữ liệu (xa đường 0), đáy vuông trên đường 0; khoảng hở 2px giữa các đoạn chồng. */
function barPath(x, v0, v1, bw) {
  const top = Math.min(y(v0), y(v1)), bottom = Math.max(y(v0), y(v1))
  const hh = bottom - top
  if (hh < 0.5) return ''
  const r = Math.min(4, bw / 2, hh)
  return v1 >= v0
    ? `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${bottom}Z`
    : `M${x},${top}V${bottom - r}Q${x},${bottom} ${x + r},${bottom}H${x + bw - r}Q${x + bw},${bottom} ${x + bw},${bottom - r}V${top}Z`
}
const rects = computed(() => {
  const out = []
  for (let i = 0; i < n.value; i++) {
    let pos = 0, neg = 0
    bars.value.forEach((s, j) => {
      const v = s.values[i] ?? 0
      let from = 0, to = v
      if (props.stacked) {
        if (v >= 0) { from = pos; to = pos + v; pos = to } else { from = neg; to = neg + v; neg = to }
      }
      const gap = props.stacked && from !== 0 ? (v >= 0 ? 1 : -1) * ((domain.value.max - domain.value.min) / h.value) * 2 : 0
      out.push({ key: `${s.id}-${i}`, color: s.color, d: barPath(bx(i, j), from + gap, to, barW.value) })
    })
  }
  return out
})
const linePath = (s) => s.values.map((v, i) => (v == null ? '' : `${i && s.values[i - 1] != null ? 'L' : 'M'}${cx(i).toFixed(1)},${y(v).toFixed(1)}`)).join('')
const tipStyle = computed(() => {
  const left = cx(hover.value ?? 0)
  return { left: `${left}px`, top: `${M.t}px`, transform: left > width.value * 0.6 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)' }
})
function onKey(e) {
  if (!n.value) return
  if (e.key === 'ArrowRight') hover.value = Math.min(n.value - 1, (hover.value ?? -1) + 1)
  else if (e.key === 'ArrowLeft') hover.value = Math.max(0, (hover.value ?? n.value) - 1)
  else if (e.key === 'Escape') hover.value = null
  else return
  e.preventDefault()
}
</script>

<template>
  <section class="ad-panel ad-chart">
    <div class="wk-between">
      <div>
        <h2>{{ title }}</h2>
        <p v-if="note" class="wk-small wk-muted" style="margin: 2px 0 0">{{ note }}</p>
      </div>
      <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" :aria-pressed="table" @click="table = !table">{{ table ? 'Xem biểu đồ' : 'Xem dạng bảng' }}</button>
    </div>
    <ul v-if="series.length > 1" class="ad-legend">
      <li v-for="s in series" :key="s.id">
        <svg width="14" height="10" aria-hidden="true">
          <line v-if="s.kind === 'line'" x1="0" x2="14" y1="5" y2="5" :style="{ stroke: `var(--${s.color})` }" stroke-width="2" />
          <rect v-else width="10" height="10" rx="2" :style="{ fill: `var(--${s.color})` }" />
        </svg>
        {{ s.name }}
      </li>
    </ul>
    <div v-if="table" class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th></th><th v-for="s in series" :key="s.id" class="num">{{ s.name }}</th></tr></thead>
        <tbody><tr v-for="(c, i) in categories" :key="i"><td>{{ tipTitle(i) }}</td><td v-for="s in series" :key="s.id" class="num">{{ format(s.values[i]) }}</td></tr></tbody>
      </table>
    </div>
    <div v-else ref="el" class="ad-chart-plot" :style="{ height: `${height}px` }" tabindex="0" :aria-label="`${title}. Dùng phím mũi tên để xem từng mốc.`" @keydown="onKey" @blur="hover = null">
      <svg v-if="width > 0" :width="width" :height="height" role="img" :aria-label="title" @pointerleave="hover = null">
        <g v-for="t in domain.ticks" :key="t">
          <line :x1="M.l" :x2="M.l + w" :y1="y(t)" :y2="y(t)" :class="t === 0 ? 'ad-chart-zero' : 'ad-chart-grid'" />
          <text :x="M.l - 8" :y="y(t)" class="ad-chart-axis" text-anchor="end" dominant-baseline="middle">{{ axisFormat(t) }}</text>
        </g>
        <rect v-if="hover != null" :x="M.l + slot * hover" :y="M.t" :width="slot" :height="h" class="ad-chart-hover" />
        <path v-for="r in rects" :key="r.key" :d="r.d" :style="{ fill: `var(--${r.color})` }" />
        <g v-for="s in lines" :key="s.id">
          <path :d="linePath(s)" fill="none" :style="{ stroke: `var(--${s.color})` }" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
          <circle v-for="(v, i) in s.values" v-show="v != null" :key="i" :cx="cx(i)" :cy="y(v ?? 0)" :r="hover === i ? 5 : 4" class="ad-chart-dot" :style="{ fill: `var(--${s.color})` }" />
        </g>
        <g v-for="(c, i) in categories" :key="i">
          <text v-if="i % every === 0" :x="cx(i)" :y="height - 9" class="ad-chart-axis" text-anchor="middle">{{ c }}</text>
          <rect :x="M.l + slot * i" :y="0" :width="slot" :height="height" fill="transparent" @pointerenter="hover = i" />
        </g>
      </svg>
      <div v-if="hover != null && width > 0" class="ad-chart-tip" role="status" :style="tipStyle">
        <strong>{{ tipTitle(hover) }}</strong>
        <div v-for="s in series" :key="s.id" class="ad-chart-tip-row">
          <svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" :style="{ fill: `var(--${s.color})` }" /></svg>
          <span>{{ s.name }}</span>
          <b>{{ format(s.values[hover]) }}</b>
        </div>
      </div>
    </div>
  </section>
</template>
