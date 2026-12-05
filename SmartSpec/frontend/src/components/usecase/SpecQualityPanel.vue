<template>
  <Teleport to="body">
    <div class="sq-overlay" @click.self="$emit('close')">
      <aside class="sq-panel" role="dialog" aria-modal="true" aria-labelledby="sq-title">
        <header class="sq-head">
          <div>
            <h3 id="sq-title">Kiểm tra đặc tả</h3>
            <p class="sq-muted">Quét theo quy tắc, không dùng AI và không tốn lượt AI.</p>
          </div>
          <button class="sq-x" aria-label="Đóng" @click="$emit('close')">
            <span class="material-symbols-outlined">close</span>
          </button>
        </header>

        <p v-if="loading" class="sq-pad sq-muted">Đang kiểm tra…</p>
        <p v-else-if="error" class="sq-pad sq-error">{{ error }}</p>
        <template v-else-if="data">
          <div class="sq-summary">
            <div class="sq-score">
              <span class="sq-score__num">{{ data.score }}</span>
              <span class="sq-muted">/100</span>
            </div>
            <div class="sq-sub">
              <div>{{ data.totals.usecases }} use case · {{ data.totals.testcases }} test case · {{ data.totals.tables }} bảng</div>
              <div class="sq-filters" role="group" aria-label="Lọc theo mức">
                <button
                  v-for="f in FILTERS"
                  :key="f.key"
                  class="sq-chip"
                  :class="{ on: filter === f.key }"
                  :aria-pressed="filter === f.key"
                  @click="filter = f.key"
                >
                  <span v-if="f.icon" class="material-symbols-outlined" :class="'sev-' + f.key">{{ f.icon }}</span>
                  {{ f.label }} {{ f.key === 'all' ? data.issues.length : data.counts[f.key] }}
                </button>
              </div>
            </div>
          </div>

          <p v-if="!data.issues.length" class="sq-pad">
            <span class="material-symbols-outlined sev-ok">check_circle</span>
            Không thấy vấn đề nào. Đặc tả đầy đủ.
          </p>
          <ul v-else class="sq-list">
            <li v-for="(i, n) in shown" :key="n" class="sq-item">
              <span class="material-symbols-outlined" :class="'sev-' + i.severity" :title="SEV[i.severity].label">
                {{ SEV[i.severity].icon }}
              </span>
              <div class="sq-item__body">
                <div class="sq-item__name">
                  <span class="sq-kind">{{ KIND[i.target.kind] }}</span>{{ i.target.name }}
                </div>
                <div class="sq-muted">{{ i.message }}</div>
              </div>
              <button v-if="linkOf(i)" class="sq-go" @click="go(i)">{{ linkOf(i).label }}</button>
            </li>
          </ul>
          <p v-if="filtered.length > shown.length" class="sq-pad">
            <button class="sq-go" @click="limit += 100">Xem thêm {{ filtered.length - shown.length }} mục</button>
          </p>
        </template>
      </aside>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { usecaseApi } from '@/api/project'

const props = defineProps({
  projectId: { type: String, required: true },
  versionId: { type: String, required: true },
})
const emit = defineEmits(['close', 'open-usecase'])
const router = useRouter()

const SEV = {
  error: { icon: 'error', label: 'Lỗi' },
  warning: { icon: 'warning', label: 'Cảnh báo' },
  info: { icon: 'info', label: 'Gợi ý' },
}
const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'error', label: 'Lỗi', icon: 'error' },
  { key: 'warning', label: 'Cảnh báo', icon: 'warning' },
  { key: 'info', label: 'Gợi ý', icon: 'info' },
]
const KIND = { usecase: 'Use case', testcase: 'Test case', table: 'Bảng' }

const data = ref(null)
const loading = ref(true)
const error = ref('')
const filter = ref('all')
const limit = ref(100)
const filtered = computed(() => (data.value?.issues ?? []).filter((i) => filter.value === 'all' || i.severity === filter.value))
const shown = computed(() => filtered.value.slice(0, limit.value))

function linkOf(i) {
  const k = i.target.kind
  if (k === 'usecase' && i.code === 'uc_untested') return { label: 'Sinh test case' }
  if (k === 'usecase') return { label: 'Mở' }
  if (k === 'testcase') return { label: 'Mở' }
  if (k === 'table') return { label: 'Xem CSDL' }
  return null
}
function go(i) {
  const base = `/project/${props.projectId}`
  const k = i.target.kind
  if (k === 'usecase' && i.code === 'uc_untested') router.push({ path: `${base}/testcases`, query: { generateFor: i.target.id } })
  else if (k === 'usecase') emit('open-usecase', i.target.id)
  else if (k === 'testcase') router.push({ path: `${base}/testcases`, query: { open: i.target.id } })
  else router.push(`${base}/database`)
  emit('close')
}

onMounted(async () => {
  try {
    const r = await usecaseApi.getSpecQuality(props.versionId)
    data.value = r.data?.data ?? null
  } catch (e) {
    error.value = e?.response?.data?.message || 'Không kiểm tra được đặc tả. Vui lòng thử lại.'
  } finally {
    loading.value = false
  }
})
</script>

<style scoped>
.sq-overlay {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.35);
  z-index: 1000;
  display: flex;
  justify-content: flex-end;
}
.sq-panel {
  width: min(560px, 100%);
  height: 100%;
  background: var(--surface);
  color: var(--text);
  border-left: 1px solid var(--border);
  display: flex;
  flex-direction: column;
}
.sq-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 16px 18px;
  border-bottom: 1px solid var(--border);
}
.sq-head h3 {
  margin: 0 0 2px;
  font-size: 1rem;
  color: var(--ink);
}
.sq-x {
  background: none;
  border: 0;
  cursor: pointer;
  color: var(--muted);
}
.sq-pad {
  padding: 12px 18px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.sq-muted {
  color: var(--muted);
  font-size: 12px;
  margin: 0;
}
.sq-error {
  color: var(--danger);
}
.sq-summary {
  display: flex;
  gap: 16px;
  align-items: center;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.sq-score__num {
  font-size: 2rem;
  font-weight: 700;
  color: var(--ink);
}
.sq-sub {
  display: grid;
  gap: 8px;
  font-size: 13px;
}
.sq-filters {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.sq-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  border-radius: 999px;
  padding: 3px 10px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.sq-chip.on {
  background: var(--ink);
  color: var(--ink-text, #fff);
  border-color: var(--ink);
}
.sq-chip .material-symbols-outlined {
  font-size: 15px;
}
.sq-list {
  list-style: none;
  margin: 0;
  padding: 4px 0;
  overflow: auto;
  flex: 1;
}
.sq-item {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 8px 18px;
  border-bottom: 1px solid var(--border);
}
.sq-item__body {
  flex: 1;
  min-width: 0;
}
.sq-item__name {
  font-size: 13px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
.sq-kind {
  font-size: 11px;
  color: var(--muted);
  margin-right: 6px;
}
.sq-go {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  border-radius: var(--radius-sm, 6px);
  padding: 3px 10px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  white-space: nowrap;
}
.sq-go:hover {
  background: var(--sunken);
}
.material-symbols-outlined {
  font-size: 18px;
}
.sev-error {
  color: var(--danger);
}
.sev-warning {
  color: var(--warning, #b7791f);
}
.sev-info {
  color: var(--muted);
}
.sev-ok {
  color: var(--success);
}
</style>
