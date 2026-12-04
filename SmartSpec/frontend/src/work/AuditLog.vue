<script setup>
import { computed, ref, watch } from 'vue'
import { useResource } from './useResource'
import { AUDIT_FAMILIES, auditActionLabel, auditDetail, displayIp } from './auditLabels'
import ExportMenu from './ExportMenu.vue'

/**
 * Nhật ký kiểm toán chỉ đọc. `base` = /api/projects/<id>/audit-log, /api/workspaces/<id>/audit-log hoặc
 * /api/me/audit-log (không có bộ lọc). `exportPath` (workspace) bật nút xuất theo bộ lọc. `tick` đổi thì tải lại.
 */
const props = defineProps({
  base: { type: String, default: null },
  mine: { type: Boolean, default: false },
  exportPath: { type: String, default: null },
  tick: { type: Number, default: 0 },
})
const when = (iso) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'medium' })
const startOfDay = (day) => new Date(`${day}T00:00:00`).toISOString()
const endOfDay = (day) => new Date(new Date(`${day}T00:00:00`).getTime() + 86_400_000).toISOString()

const action = ref('')
const q = ref('')
const from = ref('')
const to = ref('')
const failedOnly = ref(false)
const size = ref(50)
watch([action, q, from, to, failedOnly], () => (size.value = 50))
const filters = computed(() => {
  const p = new URLSearchParams()
  if (action.value) p.set('action', action.value)
  if (q.value.trim()) p.set('q', q.value.trim())
  if (from.value) p.set('from', startOfDay(from.value))
  if (to.value) p.set('to', endOfDay(to.value))
  if (failedOnly.value) p.set('outcome', 'FAILED')
  return p.toString()
})
const path = computed(() => (props.base ? `${props.base}?size=${size.value}${props.mine ? '' : `&${filters.value}`}` : null))
const { data, error, reload } = useResource(path)
watch(() => props.tick, reload)
</script>

<template>
  <div class="wk-stack">
    <div v-if="!mine" class="wk-filters wk-sticky-bar">
      <select v-model="action" aria-label="Loại hành động"><option v-for="f in AUDIT_FAMILIES" :key="f.value" :value="f.value">{{ f.label }}</option></select>
      <input v-model="q" type="search" placeholder="Tìm theo người, đối tượng hoặc chi tiết…" aria-label="Tìm trong nhật ký" />
      <label class="wk-check">Từ <input v-model="from" type="date" aria-label="Từ ngày" /></label>
      <label class="wk-check">đến <input v-model="to" type="date" aria-label="Đến ngày" /></label>
      <label class="wk-check"><input v-model="failedOnly" type="checkbox" /> Chỉ thất bại</label>
      <ExportMenu v-if="exportPath" :options="[{ label: 'Nhật ký (theo bộ lọc)', path: `${exportPath}?${filters}` }]" :print="false" />
    </div>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <p v-if="!data && !error" class="wk-muted">Đang tải…</p>
    <section v-if="data?.items.length === 0" class="wk-card wk-stack">
      <h2>Không có bản ghi nào</h2>
      <p class="wk-muted">Thử bỏ bớt bộ lọc.</p>
    </section>
    <section v-if="data?.items.length" class="wk-card" style="overflow-x: auto">
      <table class="wk-table">
        <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Đối tượng</th></tr></thead>
        <tbody>
          <tr v-for="e in data.items" :key="e.id">
            <td class="wk-muted" style="white-space: nowrap">{{ when(e.createdAt) }}</td>
            <td>{{ e.actorName ?? '—' }}<div v-if="e.ip" class="wk-muted wk-small">{{ displayIp(e.ip) }}</div></td>
            <td>
              <strong>{{ auditActionLabel(e.action) }}</strong>
              <span v-if="e.outcome === 'FAILED'" class="wk-chip wk-blocked" style="margin-left: 6px">Thất bại</span>
              <div v-if="e.detail" class="wk-muted wk-small">{{ auditDetail(e.detail) }}</div>
            </td>
            <td>{{ e.targetLabel ?? '—' }}</td>
          </tr>
        </tbody>
      </table>
    </section>
    <div v-if="data && data.total > data.items.length">
      <button type="button" class="wk-btn wk-btn-secondary" @click="size += 50">Xem thêm ({{ data.items.length }}/{{ data.total }})</button>
    </div>
  </div>
</template>
