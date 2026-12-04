<script setup>
import { computed } from 'vue'

/** Thanh ngang một chuỗi (so sánh độ lớn giữa các mục), nhãn tên + giá trị luôn hiện nên không cần chú thích hay bảng riêng. */
const props = defineProps({
  title: { type: String, required: true },
  note: { type: String, default: '' },
  items: { type: Array, required: true }, // { key, label, value, sub? }
  format: { type: Function, default: (v) => new Intl.NumberFormat('vi-VN').format(v ?? 0) },
  color: { type: String, default: 'viz-1' },
  empty: { type: String, default: 'Chưa có dữ liệu.' },
})
const max = computed(() => Math.max(1, ...props.items.map((i) => i.value)))
</script>

<template>
  <section class="ad-panel ad-chart">
    <h2>{{ title }}</h2>
    <p v-if="note" class="wk-small wk-muted" style="margin: 2px 0 0">{{ note }}</p>
    <p v-if="!items.length" class="wk-muted wk-small">{{ empty }}</p>
    <ul v-else class="ad-barlist">
      <li v-for="it in items" :key="it.key">
        <span class="ad-barlist-label">{{ it.label }}</span>
        <span class="ad-barlist-track"><span class="ad-barlist-fill" :style="{ width: `${Math.max(1.5, (it.value / max) * 100)}%`, background: `var(--${color})` }" /></span>
        <span class="ad-barlist-value">{{ format(it.value) }}<small v-if="it.sub" class="wk-muted"> · {{ it.sub }}</small></span>
      </li>
    </ul>
  </section>
</template>
