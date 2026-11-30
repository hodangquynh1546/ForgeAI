<script setup>
import { ref } from 'vue'
import { exportChart, toneColor } from './chartUtils'

/** Tiêu đề, ghi chú, chú giải (khi có từ hai chuỗi), nút xuất SVG/PNG và chuyển sang dạng bảng. */
defineProps({
  title: { type: String, required: true },
  note: { type: String, default: '' },
  legend: { type: Array, default: () => [] },
  head: { type: Array, required: true },
  rows: { type: Array, required: true },
})
const table = ref(false)
const error = ref(null)
const root = ref(null)
async function save(format, title) {
  error.value = null
  try {
    await exportChart(root.value, format, title)
  } catch (e) {
    error.value = e?.message || 'Không xuất được biểu đồ.'
  }
}
</script>

<template>
  <section ref="root" class="wk-card wk-stack chart-card">
    <div class="wk-between">
      <div class="wk-stack" style="gap: 2px">
        <h2>{{ title }}</h2>
        <p v-if="note" class="wk-muted wk-small chart-note" style="margin: 0">{{ note }}</p>
      </div>
      <div class="wk-row">
        <template v-if="!table">
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="save('svg', title)">SVG</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="save('png', title)">PNG</button>
        </template>
        <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="table = !table">{{ table ? 'Xem biểu đồ' : 'Xem dạng bảng' }}</button>
      </div>
    </div>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <ul v-if="legend.length > 1" class="chart-legend">
      <li v-for="item in legend" :key="item.name">
        <svg width="22" height="10" aria-hidden="true">
          <rect v-if="item.area" x="0" y="1" width="22" height="8" rx="2" :fill="toneColor(item.tone)" />
          <circle v-else-if="item.dot" cx="11" cy="5" r="4" :fill="toneColor(item.tone)" />
          <line v-else x1="0" y1="5" x2="22" y2="5" :stroke="toneColor(item.tone)" stroke-width="2" stroke-linecap="round" :stroke-dasharray="item.dash ? '5 4' : undefined" />
        </svg>
        {{ item.name }}
      </li>
    </ul>
    <div v-if="table" class="chart-table-wrap">
      <table class="wk-table">
        <thead><tr><th v-for="h in head" :key="h">{{ h }}</th></tr></thead>
        <tbody><tr v-for="(row, i) in rows" :key="i"><td v-for="(cell, j) in row" :key="j">{{ cell }}</td></tr></tbody>
      </table>
    </div>
    <slot v-else />
  </section>
</template>
