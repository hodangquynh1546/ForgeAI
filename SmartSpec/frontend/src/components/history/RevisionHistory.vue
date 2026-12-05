<script setup>
import { computed, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { appConfirm } from '@/utils/dialog'
import { fieldLabel, priorityLabel, testTypeLabel } from '@/utils/fieldLabels'

/**
 * Lịch sử nội dung của một use case / test case (bản chụp trước mỗi lần sửa/xoá, xuyên phiên bản theo lineage).
 * Bấm một bản để xem các trường khác bản hiện tại; "Khôi phục" phát `restore` với nội dung cũ, nơi dùng gửi qua đúng API
 * sửa sẵn có (bump bản nháp, khoá lạc quan, realtime đều giữ nguyên).
 */
const props = defineProps({
  show: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  entity: { type: String, required: true }, // 'usecase' | 'testcase'
  item: { type: Object, default: null }, // bản hiện tại
  canRestore: { type: Boolean, default: true },
})
const emit = defineEmits(['close', 'restore'])

// cùng danh sách trường "không phải nội dung" với backend (internal/hooks/revisions.ts)
const COMMON_META = ['_id', '__v', 'id_internal', 'project_id', 'version_id', 'lineage_id', 'audit', 'createdAt', 'updatedAt', 'created_at', 'updated_at', 'created_by', 'updated_by', 'review', 'bug']
const META = {
  usecase: [...COMMON_META, 'implementation'],
  testcase: [...COMMON_META, 'status', 'actual_result', 'executed_by', 'executed_at', 'execution_history', 'execution_logs', 'insights'],
}
// trường giao diện tự gắn thêm (không có ở máy chủ)
const UI_ONLY = /^(isNew|_ui|selected|highlight)/

const rows = ref(null)
const failure = ref('')
const open = ref(null)
const lineage = computed(() => String(props.item?.lineage_id || props.item?._id || ''))

async function load() {
  rows.value = null
  failure.value = ''
  open.value = null
  try {
    const { data } = await axiosClient.get(`/api/history/projects/${props.projectId}/${props.entity}/${lineage.value}`)
    rows.value = data.data
  } catch (e) {
    rows.value = []
    failure.value = e?.response?.data?.message || 'Không tải được lịch sử'
  }
}
watch(() => props.show && lineage.value, (on) => on && load(), { immediate: true })

const content = (doc) => Object.fromEntries(Object.entries(doc ?? {}).filter(([k, v]) => !META[props.entity].includes(k) && !UI_ONLY.test(k) && v !== undefined))
// mã nội bộ (id của tác nhân, bước, …) do máy chủ sinh lại khi lưu: không tính là khác, không hiển thị
const ID_KEY = /^(_?id|.*_id)$/
const clean = (v) =>
  Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k]) => !ID_KEY.test(k)).map(([k, x]) => [k, clean(x)])) : v
const same = (a, b) => JSON.stringify(clean(a) ?? null) === JSON.stringify(clean(b) ?? null) || (isEmpty(a) && isEmpty(b))
const isEmpty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)
function diff(snapshot) {
  const cur = content(props.item)
  const keys = [...new Set([...Object.keys(snapshot ?? {}), ...Object.keys(cur)])]
  return keys.filter((k) => !same(snapshot?.[k], cur[k])).map((k) => ({ key: k, label: fieldLabel(k), before: snapshot?.[k], now: cur[k] }))
}
const diffs = computed(() => Object.fromEntries((rows.value ?? []).map((r) => [r.id, diff(r.snapshot)])))

const VALUE_LABEL = { priority: priorityLabel, frequency: priorityLabel, severity: priorityLabel, test_type: testTypeLabel }
function fmt(v, key) {
  if (isEmpty(v)) return '—'
  if (typeof v !== 'object') return VALUE_LABEL[key] ? VALUE_LABEL[key](v) : String(v)
  v = clean(v)
  const one = (x) => (x && typeof x === 'object' ? Object.values(x).filter((y) => y !== null && y !== '' && typeof y !== 'object').join(' · ') : String(x))
  return Array.isArray(v) ? v.map((x, i) => `${i + 1}. ${one(x)}`).join('\n') : one(v)
}
const dtf = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const when = (v) => dtf.format(new Date(v))

async function restore(r) {
  const n = diffs.value[r.id]?.length ?? 0
  if (!n) return
  if (!(await appConfirm(`Khôi phục ${n} trường về nội dung lúc ${when(r.at)}? Thay đổi sau đó sẽ được lưu lại trong lịch sử, có thể khôi phục ngược.`, { confirmLabel: 'Khôi phục' }))) return
  emit('restore', r.snapshot)
}
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="rh-overlay" role="presentation" @click.self="emit('close')">
      <section class="rh-panel" role="dialog" aria-modal="true" aria-labelledby="rh-title">
        <header class="rh-head">
          <div>
            <h2 id="rh-title">Lịch sử chỉnh sửa</h2>
            <small class="rh-muted" data-no-i18n>{{ item?.name || item?.title }}</small>
          </div>
          <button class="rh-icon" type="button" aria-label="Đóng" @click="emit('close')"><span class="material-symbols-outlined">close</span></button>
        </header>
        <div class="rh-body">
          <p v-if="rows === null" class="rh-muted">Đang tải…</p>
          <p v-else-if="failure" class="rh-error">{{ failure }}</p>
          <p v-else-if="!rows.length" class="rh-muted">Chưa có lịch sử. Mỗi lần sửa từ nay sẽ được lưu lại bản trước đó (tối đa 50 bản).</p>
          <ol v-else class="rh-list">
            <li v-for="r in rows" :key="r.id" :class="{ open: open === r.id }">
              <button type="button" class="rh-row" :aria-expanded="open === r.id" @click="open = open === r.id ? null : r.id">
                <span class="material-symbols-outlined">{{ r.action === 'delete' ? 'delete' : 'history' }}</span>
                <span class="rh-when">{{ when(r.at) }}</span>
                <span class="rh-who" data-no-i18n>{{ r.by?.name || 'Hệ thống' }}</span>
                <span class="rh-tag">{{ r.action === 'delete' ? 'Trước khi xoá' : 'Trước khi sửa' }}</span>
                <span class="rh-count">{{ diffs[r.id].length ? `${diffs[r.id].length} trường khác bản hiện tại` : 'Giống bản hiện tại' }}</span>
              </button>
              <div v-if="open === r.id" class="rh-diff">
                <table v-if="diffs[r.id].length">
                  <thead><tr><th>Trường</th><th>Bản này</th><th>Hiện tại</th></tr></thead>
                  <tbody>
                    <tr v-for="d in diffs[r.id]" :key="d.key">
                      <th scope="row">{{ d.label }}</th>
                      <td class="old" data-no-i18n>{{ fmt(d.before, d.key) }}</td>
                      <td class="new" data-no-i18n>{{ fmt(d.now, d.key) }}</td>
                    </tr>
                  </tbody>
                </table>
                <div v-if="canRestore && diffs[r.id].length" class="rh-actions">
                  <button class="rh-btn" type="button" @click="restore(r)"><span class="material-symbols-outlined">restore</span> Khôi phục bản này</button>
                </div>
              </div>
            </li>
          </ol>
        </div>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.rh-overlay { position: fixed; inset: 0; z-index: 1100; background: rgba(0, 0, 0, 0.35); display: flex; justify-content: flex-end; }
.rh-panel { width: min(760px, 100%); height: 100%; background: var(--surface); color: var(--text); display: flex; flex-direction: column; box-shadow: var(--shadow-pop); }
.rh-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px 20px; border-bottom: 1px solid var(--border); }
.rh-head h2 { margin: 0 0 2px; font-size: 17px; }
.rh-body { flex: 1; overflow: auto; padding: 14px 20px 24px; }
.rh-muted { color: var(--muted); font-size: 13px; }
.rh-error { color: var(--danger); font-size: 13px; }
.rh-icon { border: 0; background: none; cursor: pointer; color: var(--muted); padding: 4px; border-radius: var(--radius-sm); }
.rh-icon:hover { background: var(--sunken); color: var(--text); }
.rh-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.rh-list > li { border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.rh-list > li.open { border-color: var(--border-strong); }
.rh-row { width: 100%; display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 0; background: none; color: inherit; font: inherit; font-size: 13px; text-align: left; cursor: pointer; }
.rh-row:hover { background: var(--sunken); }
.rh-row .material-symbols-outlined { font-size: 18px; color: var(--muted); }
.rh-when { font-weight: 600; white-space: nowrap; }
.rh-who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px; }
.rh-tag { font-size: 11.5px; padding: 1px 8px; border-radius: 999px; background: var(--sunken); color: var(--muted); white-space: nowrap; }
.rh-count { margin-left: auto; color: var(--muted); white-space: nowrap; }
.rh-diff { padding: 4px 12px 12px; }
.rh-diff table { width: 100%; border-collapse: collapse; font-size: 12.5px; table-layout: fixed; }
.rh-diff th, .rh-diff td { text-align: left; vertical-align: top; padding: 6px 8px; border-top: 1px solid var(--border); white-space: pre-wrap; word-break: break-word; }
.rh-diff thead th { color: var(--muted); font-weight: 600; border-top: 0; }
.rh-diff thead th:first-child, .rh-diff tbody th { width: 22%; }
.rh-diff td.old { background: var(--danger-soft); }
.rh-diff td.new { background: var(--success-soft); }
.rh-actions { display: flex; justify-content: flex-end; margin-top: 10px; }
.rh-btn { display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: var(--radius-sm); background: var(--ink); color: var(--ink-text); padding: 7px 12px; font: inherit; font-size: 13px; cursor: pointer; }
.rh-btn .material-symbols-outlined { font-size: 18px; }
</style>
