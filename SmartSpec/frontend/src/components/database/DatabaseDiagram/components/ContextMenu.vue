<template>
  <div
    ref="root"
    class="context-menu"
    :style="{
      left: x + 'px',
      top: y + 'px',
    }"
  >
    <div class="context-menu-item" @click="$emit('add-new-table')">Thêm bảng mới</div>
    <div class="context-menu-item" @click="$emit('auto-layout')">Tự động bố trí</div>
    <div class="context-menu-item" @click="$emit('clear-selection')">Bỏ chọn</div>
    <div class="context-menu-item" @click="$emit('export-as-image')">Xuất thành ảnh</div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

defineProps({
  x: Number,
  y: Number,
})
const emit = defineEmits(['add-new-table', 'auto-layout', 'clear-selection', 'export-as-image', 'close'])
const root = ref(null)

// bấm ra ngoài menu thì đóng
function handleClickOutside(event) {
  if (root.value && !root.value.contains(event.target)) emit('close')
}
onMounted(() => document.addEventListener('click', handleClickOutside))
onBeforeUnmount(() => document.removeEventListener('click', handleClickOutside))
</script>

<style scoped>
.context-menu {
  position: fixed;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05);
  z-index: 1000;
  min-width: 160px;
}

.context-menu-item {
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
  color: var(--text);
  transition: background-color 0.2s ease;
}

.context-menu-item:hover {
  background: var(--sunken);
}

.context-menu-item:first-child {
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
}

.context-menu-item:last-child {
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
}
</style>