<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { downloadWh } from './client'
import { errorMessage } from './errors'

/**
 * Nút "Xuất dữ liệu" với menu nhỏ: mỗi mục là một bộ dữ liệu, tải CSV hoặc Excel. `path` là endpoint chưa có
 * `format` (giữ nguyên query sẵn có). Kèm nút "Xuất PDF" mở hộp thoại in của trình duyệt (CSS in ẩn khung ứng dụng).
 */
defineProps({ options: { type: Array, required: true }, print: { type: Boolean, default: true } })
const open = ref(false)
const busy = ref(null)
const error = ref(null)
const root = ref(null)

function outside(e) {
  if (root.value && !root.value.contains(e.target)) open.value = false
}
const onKey = (e) => e.key === 'Escape' && (open.value = false)
watch(open, (o) => {
  if (o) {
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', onKey)
  } else {
    document.removeEventListener('mousedown', outside)
    document.removeEventListener('keydown', onKey)
  }
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', outside)
  document.removeEventListener('keydown', onKey)
})

async function download(option, format) {
  busy.value = `${option.label}-${format}`
  error.value = null
  try {
    await downloadWh(`${option.path}${option.path.includes('?') ? '&' : '?'}format=${format}`)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = null
  }
}
const printPage = () => window.print()
</script>

<template>
  <span class="wk-row">
    <span ref="root" class="wk-export">
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" aria-haspopup="menu" :aria-expanded="open" @click="open = !open">Xuất dữ liệu</button>
      <div v-if="open" class="wk-export-panel" role="menu">
        <div v-for="o in options" :key="o.label" class="wk-export-row">
          <span>{{ o.label }}</span>
          <span class="wk-row">
            <button v-for="f in ['csv', 'xlsx']" :key="f" type="button" role="menuitem" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="busy !== null" @click="download(o, f)">
              {{ busy === `${o.label}-${f}` ? 'Đang tải…' : f === 'csv' ? 'CSV' : 'Excel' }}
            </button>
          </span>
        </div>
        <p v-if="error" class="wk-error-line">{{ error }}</p>
      </div>
    </span>
    <button v-if="print" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="printPage">Xuất PDF</button>
  </span>
</template>
