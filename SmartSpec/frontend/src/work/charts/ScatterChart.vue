<script setup>
import { computed, ref } from 'vue'
import { fmt, niceScale, toneColor, useWidth } from './chartUtils'

/** Chấm trên trục số (ngày) với đường tham chiếu nét đứt; rê chuột chọn chấm gần nhất. */
const props = defineProps({
  points: { type: Array, required: true }, // { id, x, y, tone, title, detail }
  xMin: { type: Number, required: true },
  xMax: { type: Number, required: true },
  formatX: { type: Function, required: true },
  lines: { type: Array, default: () => [] }, // { value, name, tone }
  label: { type: String, required: true },
  height: { type: Number, default: 280 },
})
const M = { l: 42, r: 16, t: 14, b: 30 }
const { el, width } = useWidth()
const hover = ref(null)

const w = computed(() => Math.max(0, width.value - M.l - M.r))
const h = computed(() => props.height - M.t - M.b)
const scale = computed(() => niceScale(Math.max(0, ...props.points.map((p) => p.y), ...props.lines.map((l) => l.value)), false))
const span = computed(() => Math.max(1, props.xMax - props.xMin))
const x = (v) => M.l + ((v - props.xMin) / span.value) * w.value
const y = (v) => M.t + h.value - (v / scale.value.top) * h.value
const xTicks = computed(() => Array.from({ length: 5 }, (_, i) => props.xMin + (span.value * i) / 4))

function nearest(e) {
  const rect = e.currentTarget.getBoundingClientRect()
  let best = -1
  let bestDistance = 24
  props.points.forEach((p, i) => {
    const d = Math.hypot(x(p.x) - (e.clientX - rect.left), y(p.y) - (e.clientY - rect.top))
    if (d < bestDistance) {
      best = i
      bestDistance = d
    }
  })
  hover.value = best < 0 ? null : best
}
const active = computed(() => (hover.value != null ? props.points[hover.value] : null))
const tipStyle = computed(() => {
  const left = active.value ? x(active.value.x) : 0
  return { left: `${left}px`, top: `${active.value ? y(active.value.y) : 0}px`, transform: left > width.value * 0.6 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)' }
})
</script>

<template>
  <div ref="el" class="chart" :style="{ height: `${height}px` }">
    <svg v-if="width > 0" :width="width" :height="height" role="img" :aria-label="label" @pointermove="nearest" @pointerleave="hover = null">
      <g v-for="t in scale.ticks" :key="t">
        <line :x1="M.l" :x2="M.l + w" :y1="y(t)" :y2="y(t)" class="chart-grid" />
        <text :x="M.l - 8" :y="y(t)" class="chart-axis" text-anchor="end" dominant-baseline="middle">{{ fmt(t) }}</text>
      </g>
      <text v-for="t in xTicks" :key="t" :x="x(t)" :y="height - 8" class="chart-axis" text-anchor="middle">{{ formatX(Math.round(t)) }}</text>
      <g v-for="l in lines" :key="l.name" pointer-events="none">
        <line :x1="M.l" :x2="M.l + w" :y1="y(l.value)" :y2="y(l.value)" class="chart-ref" :stroke="toneColor(l.tone)" />
        <text :x="M.l + 4" :y="y(l.value) - 6" class="chart-axis">{{ l.name }}: {{ fmt(l.value) }} ngày</text>
      </g>
      <circle v-for="(p, i) in points" :key="p.id" :cx="x(p.x)" :cy="y(p.y)" :r="hover === i ? 6 : 4.5" :fill="toneColor(p.tone)" class="chart-dot" pointer-events="none" />
    </svg>
    <div v-if="active && width > 0" class="chart-tip" role="status" :style="tipStyle">
      <strong>{{ active.title }}</strong>
      <div class="wk-muted wk-small">{{ active.detail }}</div>
    </div>
  </div>
</template>
