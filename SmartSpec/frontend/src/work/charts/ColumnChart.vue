<script setup>
import { computed, ref } from 'vue'
import { columnPath, fmt, niceScale, toneColor, useWidth } from './chartUtils'

/** Cột nhóm (rộng tối đa 24px, bo góc trên) với đường tham chiếu nét đứt tuỳ chọn. Slot `extra` = dòng thêm trong chú giải. */
const props = defineProps({
  categories: { type: Array, required: true },
  series: { type: Array, required: true }, // { id, name, values, tone }
  label: { type: String, required: true },
  reference: { type: Object, default: null }, // { value, name }
  height: { type: Number, default: 280 },
})
const M = { l: 42, r: 16, t: 20, b: 34 }
const { el, width } = useWidth()
const hover = ref(null)

const n = computed(() => props.categories.length)
const w = computed(() => Math.max(0, width.value - M.l - M.r))
const h = computed(() => props.height - M.t - M.b)
const scale = computed(() => niceScale(Math.max(0, props.reference?.value ?? 0, ...props.series.flatMap((s) => s.values))))
const y = (v) => M.t + h.value - (v / scale.value.top) * h.value
const slot = computed(() => (n.value > 0 ? w.value / n.value : 0))
const k = computed(() => props.series.length)
const barW = computed(() => Math.max(4, Math.min(24, (slot.value * 0.7 - 2 * (k.value - 1)) / k.value)))
const groupW = computed(() => barW.value * k.value + 2 * (k.value - 1))
const labelValues = computed(() => n.value <= 10 && k.value <= 2 && barW.value >= 14)
const every = computed(() => Math.max(1, Math.ceil(n.value / Math.max(1, Math.floor(w.value / 64)))))
const cx = (i) => M.l + slot.value * i + slot.value / 2
const bx = (i, j) => cx(i) - groupW.value / 2 + j * (barW.value + 2)
const bh = (v) => h.value - (y(v) - M.t)
const tipStyle = computed(() => {
  const left = cx(hover.value ?? 0)
  return { left: `${left}px`, top: `${M.t + 4}px`, transform: left > width.value * 0.6 ? 'translateX(calc(-100% - 14px))' : 'translateX(14px)' }
})
</script>

<template>
  <div ref="el" class="chart" :style="{ height: `${height}px` }">
    <svg v-if="width > 0" :width="width" :height="height" role="img" :aria-label="label" @pointerleave="hover = null">
      <g v-for="t in scale.ticks" :key="t">
        <line :x1="M.l" :x2="M.l + w" :y1="y(t)" :y2="y(t)" class="chart-grid" />
        <text :x="M.l - 8" :y="y(t)" class="chart-axis" text-anchor="end" dominant-baseline="middle">{{ fmt(t) }}</text>
      </g>
      <g v-for="(c, i) in categories" :key="i">
        <rect :x="M.l + slot * i" :y="M.t" :width="slot" :height="h" :class="hover === i ? 'chart-hit chart-hit-on' : 'chart-hit'" @pointerenter="hover = i" />
        <g v-for="(s, j) in series" :key="s.id" pointer-events="none">
          <path v-if="bh(s.values[i]) > 0" :d="columnPath(bx(i, j), y(s.values[i]), barW, bh(s.values[i]))" :fill="toneColor(s.tone)" />
          <text v-if="labelValues" :x="bx(i, j) + barW / 2" :y="y(s.values[i]) - 6" class="chart-value" text-anchor="middle">{{ fmt(s.values[i]) }}</text>
        </g>
        <text v-if="i % every === 0" :x="cx(i)" :y="height - 12" class="chart-axis" text-anchor="middle">{{ c.length > 12 ? `${c.slice(0, 11)}…` : c }}</text>
      </g>
      <g v-if="reference" pointer-events="none">
        <line :x1="M.l" :x2="M.l + w" :y1="y(reference.value)" :y2="y(reference.value)" class="chart-ref" />
        <text :x="M.l + 4" :y="y(reference.value) - 6" class="chart-axis">{{ reference.name }}: {{ fmt(reference.value) }}</text>
      </g>
    </svg>
    <div v-if="hover != null && width > 0" class="chart-tip" role="status" :style="tipStyle">
      <strong>{{ categories[hover] }}</strong>
      <div v-for="s in series" :key="s.id" class="chart-tip-row">
        <svg width="10" height="10" aria-hidden="true"><rect width="10" height="10" rx="2" :fill="toneColor(s.tone)" /></svg>
        <span>{{ s.name }}</span>
        <b>{{ fmt(s.values[hover]) }}</b>
      </div>
      <slot name="extra" :index="hover" />
    </div>
  </div>
</template>
