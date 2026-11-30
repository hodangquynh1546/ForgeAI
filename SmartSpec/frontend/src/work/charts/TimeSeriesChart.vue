<script setup>
import { computed, ref } from 'vue'
import { fmt, linePath, niceScale, toneColor, useWidth } from './chartUtils'

/** Đường và vùng chồng trên trục ngày; rê chuột hoặc phím mũi tên để xem từng ngày. */
const props = defineProps({
  labels: { type: Array, required: true },
  titles: { type: Array, required: true },
  series: { type: Array, required: true }, // { id, name, values, tone, dash?, area? }
  label: { type: String, required: true },
  height: { type: Number, default: 280 },
  integer: { type: Boolean, default: true },
})
const M = { l: 42, r: 16, t: 12, b: 30 }
const { el, width } = useWidth()
const hover = ref(null)

const n = computed(() => props.labels.length)
const w = computed(() => Math.max(0, width.value - M.l - M.r))
const h = computed(() => props.height - M.t - M.b)
const areas = computed(() => props.series.filter((s) => s.area))
const lines = computed(() => props.series.filter((s) => !s.area))
// Vẽ lớp trên cùng trước để lớp dưới (đầu danh sách) nằm trên cùng khi chồng.
const areaLayers = computed(() => areas.value.map((s, j) => ({ id: s.id, tone: s.tone, j })).reverse())
// Đỉnh cộng dồn của các vùng chồng; null khi ngày đó thiếu dữ liệu ở lớp nào.
const tops = computed(() =>
  areas.value.map((_, j) =>
    props.labels.map((_, i) => {
      let sum = 0
      for (let k = 0; k <= j; k++) {
        const v = areas.value[k].values[i]
        if (v == null) return null
        sum += v
      }
      return sum
    }),
  ),
)
const scale = computed(() => {
  const all = [...lines.value.flatMap((s) => s.values), ...(tops.value.at(-1) ?? [])].filter((v) => v != null)
  return niceScale(Math.max(0, ...all), props.integer)
})
const x = (i) => (n.value > 1 ? M.l + (i * w.value) / (n.value - 1) : M.l + w.value / 2)
const y = (v) => M.t + h.value - (v / scale.value.top) * h.value
const every = computed(() => Math.max(1, Math.ceil(n.value / Math.max(1, Math.floor(w.value / 56)))))

function areaPath(j) {
  const upper = tops.value[j]
  const lower = j === 0 ? props.labels.map(() => 0) : tops.value[j - 1]
  let d = ''
  let start = -1
  for (let i = 0; i <= n.value; i++) {
    const ok = i < n.value && upper[i] != null && lower[i] != null
    if (ok && start < 0) start = i
    if (!ok && start >= 0) {
      const idx = Array.from({ length: i - start }, (_, k) => start + k)
      d +=
        'M' +
        idx.map((k) => `${x(k).toFixed(1)},${y(upper[k]).toFixed(1)}`).join('L') +
        'L' +
        [...idx].reverse().map((k) => `${x(k).toFixed(1)},${y(lower[k]).toFixed(1)}`).join('L') +
        'Z'
      start = -1
    }
  }
  return d
}
function move(e) {
  if (n.value < 2 || w.value <= 0) return
  const rect = e.currentTarget.getBoundingClientRect()
  const i = Math.round(((e.clientX - rect.left - M.l) / w.value) * (n.value - 1))
  hover.value = Math.min(n.value - 1, Math.max(0, i))
}
function onKey(e) {
  if (e.key === 'ArrowRight') hover.value = Math.min(n.value - 1, (hover.value ?? -1) + 1)
  else if (e.key === 'ArrowLeft') hover.value = Math.max(0, (hover.value ?? n.value) - 1)
  else if (e.key === 'Escape') hover.value = null
}
const tipStyle = computed(() => {
  const left = x(hover.value ?? 0)
  return { left: `${left}px`, top: `${M.t + 4}px`, transform: left > width.value * 0.6 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)' }
})
</script>

<template>
  <div ref="el" class="chart" :style="{ height: `${height}px` }">
    <svg
      v-if="width > 0"
      :width="width"
      :height="height"
      role="img"
      :aria-label="label"
      tabindex="0"
      @keydown="onKey"
      @blur="hover = null"
      @pointermove="move"
      @pointerleave="hover = null"
    >
      <g v-for="t in scale.ticks" :key="t">
        <line :x1="M.l" :x2="M.l + w" :y1="y(t)" :y2="y(t)" class="chart-grid" />
        <text :x="M.l - 8" :y="y(t)" class="chart-axis" text-anchor="end" dominant-baseline="middle">{{ fmt(t) }}</text>
      </g>
      <template v-for="(l, i) in labels" :key="i">
        <text v-if="i % every === 0" :x="x(i)" :y="height - 8" class="chart-axis" text-anchor="middle">{{ l }}</text>
      </template>
      <path v-for="a in areaLayers" :key="a.id" :d="areaPath(a.j)" :fill="toneColor(a.tone)" class="chart-area" />
      <path
        v-for="s in lines"
        :key="s.id"
        :d="linePath(s.values, x, y)"
        fill="none"
        :stroke="toneColor(s.tone)"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        :stroke-dasharray="s.dash ? '5 4' : undefined"
      />
      <g v-if="hover != null" pointer-events="none">
        <line :x1="x(hover)" :x2="x(hover)" :y1="M.t" :y2="M.t + h" class="chart-cross" />
        <template v-for="s in lines" :key="s.id">
          <circle v-if="s.values[hover] != null" :cx="x(hover)" :cy="y(s.values[hover])" r="4" :fill="toneColor(s.tone)" class="chart-dot" />
        </template>
      </g>
    </svg>
    <div v-if="hover != null && width > 0" class="chart-tip" role="status" :style="tipStyle">
      <strong>{{ titles[hover] }}</strong>
      <div v-for="s in series" :key="s.id" class="chart-tip-row">
        <svg width="14" height="8" aria-hidden="true">
          <rect v-if="s.area" width="14" height="8" rx="2" :fill="toneColor(s.tone)" />
          <line v-else x1="0" y1="4" x2="14" y2="4" :stroke="toneColor(s.tone)" stroke-width="2" :stroke-dasharray="s.dash ? '4 3' : undefined" />
        </svg>
        <span>{{ s.name }}</span>
        <b>{{ s.values[hover] == null ? '–' : fmt(s.values[hover]) }}</b>
      </div>
    </div>
  </div>
</template>
