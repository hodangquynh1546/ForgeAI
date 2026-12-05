<template>
  <Teleport to="body">
    <div class="vc-overlay" @click.self="$emit('close')">
      <div class="vc-modal" role="dialog" aria-modal="true" aria-labelledby="vc-title">
        <header class="vc-head">
          <h3 id="vc-title">So sánh phiên bản</h3>
          <button class="vc-x" aria-label="Đóng" @click="$emit('close')">
            <span class="material-symbols-outlined">close</span>
          </button>
        </header>

        <div class="vc-pick">
          <label>
            Bản cũ
            <select v-model="fromId">
              <option v-for="v in options" :key="v._id" :value="v._id">{{ labelOf(v) }}</option>
            </select>
          </label>
          <span class="material-symbols-outlined">arrow_forward</span>
          <label>
            Bản mới
            <select v-model="toId">
              <option v-for="v in options" :key="v._id" :value="v._id">{{ labelOf(v) }}</option>
            </select>
          </label>
        </div>

        <div class="vc-body">
          <p v-if="fromId === toId" class="vc-muted">Chọn hai phiên bản khác nhau để so sánh.</p>
          <p v-else-if="loading" class="vc-muted">Đang so sánh…</p>
          <p v-else-if="error" class="vc-error">{{ error }}</p>
          <template v-else-if="result">
            <section v-for="sec in sections" :key="sec.key" class="vc-sec">
              <h4>
                {{ sec.title }}
                <span class="vc-count">
                  +{{ sec.data.added.length }} · −{{ sec.data.removed.length }} · {{ sec.data.changed.length }} đổi ·
                  {{ sec.data.unchanged }} giữ nguyên
                </span>
              </h4>
              <p v-if="!sec.data.added.length && !sec.data.removed.length && !sec.data.changed.length" class="vc-muted">
                Không có thay đổi.
              </p>
              <ul class="vc-list">
                <li v-for="x in sec.data.added" :key="'a' + x.id" class="vc-row">
                  <span class="vc-tag vc-tag--add">Thêm</span>{{ x.name }}
                </li>
                <li v-for="x in sec.data.removed" :key="'r' + x.id" class="vc-row">
                  <span class="vc-tag vc-tag--del">Bỏ</span>{{ x.name }}
                </li>
                <li v-for="x in sec.data.changed" :key="'c' + x.id" class="vc-row vc-row--changed">
                  <button class="vc-toggle" :aria-expanded="!!open[sec.key + x.id]" @click="toggle(sec.key + x.id)">
                    <span class="vc-tag vc-tag--chg">Đổi</span>{{ x.name }}
                    <span class="vc-muted">— {{ x.fields.map((f) => f.label.toLowerCase()).join(', ') }}</span>
                    <span class="material-symbols-outlined vc-caret">{{ open[sec.key + x.id] ? 'expand_less' : 'expand_more' }}</span>
                  </button>
                  <div v-if="open[sec.key + x.id]" class="vc-fields">
                    <div v-for="f in x.fields" :key="f.field" class="vc-field">
                      <div class="vc-field__label">{{ f.label }}</div>
                      <div class="vc-field__cols">
                        <pre class="vc-before" data-no-i18n>{{ f.before || '(trống)' }}</pre>
                        <pre class="vc-after" data-no-i18n>{{ f.after || '(trống)' }}</pre>
                      </div>
                    </div>
                  </div>
                </li>
              </ul>
            </section>
          </template>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { compareVersions } from '@/api/version'

const props = defineProps({
  versions: { type: Array, default: () => [] },
  currentId: { type: String, default: '' },
})
defineEmits(['close'])

const time = (v) => new Date(v.created_at || v.createdAt || 0).getTime()
const options = computed(() => [...props.versions].sort((a, b) => time(b) - time(a)))
const labelOf = (v) =>
  `Phiên bản ${v.version_number}${v.version_temporary ? ' (bản nháp)' : ''} — ${new Date(time(v)).toLocaleDateString('vi-VN')}`

const toId = ref(props.currentId || options.value[0]?._id || '')
const initialFrom = () => {
  const to = options.value.find((v) => v._id === toId.value)
  const parent = to?.parent_version_id && options.value.find((v) => v._id === String(to.parent_version_id))
  if (parent) return parent._id
  const idx = options.value.findIndex((v) => v._id === toId.value)
  return options.value[idx + 1]?._id || options.value[0]?._id || ''
}
const fromId = ref(initialFrom())

const apiError = (e, fallback) => e?.response?.data?.message || e?.message || fallback
const result = ref(null)
const loading = ref(false)
const error = ref('')
const open = reactive({})
const toggle = (k) => (open[k] = !open[k])

const sections = computed(() =>
  result.value
    ? [
        { key: 'uc', title: 'Use case', data: result.value.usecases },
        { key: 'tc', title: 'Test case', data: result.value.testcases },
      ]
    : [],
)

watch(
  [fromId, toId],
  async ([f, t]) => {
    result.value = null
    error.value = ''
    if (!f || !t || f === t) return
    loading.value = true
    try {
      const r = await compareVersions(f, t)
      result.value = r.data?.data ?? null
    } catch (e) {
      error.value = apiError(e, 'Không so sánh được hai phiên bản này')
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)
</script>

<style scoped>
.vc-overlay {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 24px;
}
.vc-modal {
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--radius-field, 8px);
  width: min(920px, 100%);
  max-height: 88vh;
  display: flex;
  flex-direction: column;
}
.vc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.vc-head h3 {
  margin: 0;
  font-size: 1rem;
  color: var(--ink);
}
.vc-x {
  background: none;
  border: 0;
  cursor: pointer;
  color: var(--muted);
}
.vc-pick {
  display: flex;
  align-items: flex-end;
  gap: 12px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border);
  flex-wrap: wrap;
}
.vc-pick label {
  display: grid;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.vc-pick select {
  min-width: 260px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm, 6px);
  background: var(--surface);
  color: var(--text);
}
.vc-pick .material-symbols-outlined {
  color: var(--muted);
  padding-bottom: 6px;
}
.vc-body {
  overflow: auto;
  padding: 12px 18px 18px;
}
.vc-sec h4 {
  margin: 12px 0 6px;
  font-size: 0.9rem;
  color: var(--ink);
  display: flex;
  gap: 10px;
  align-items: baseline;
  flex-wrap: wrap;
}
.vc-count,
.vc-muted {
  color: var(--muted);
  font-weight: 400;
  font-size: 12px;
}
.vc-error {
  color: var(--danger);
}
.vc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 4px;
}
.vc-row {
  font-size: 13px;
  padding: 4px 0;
}
.vc-toggle {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
  text-align: left;
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
}
.vc-caret {
  margin-left: auto;
  font-size: 18px;
  color: var(--muted);
}
.vc-tag {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  border-radius: 4px;
  padding: 1px 6px;
  margin-right: 8px;
  border: 1px solid var(--border);
  background: var(--sunken);
}
.vc-tag--add {
  border-color: color-mix(in srgb, var(--success) 50%, var(--border));
}
.vc-tag--del {
  border-color: color-mix(in srgb, var(--danger) 50%, var(--border));
}
.vc-fields {
  margin: 6px 0 8px 12px;
  display: grid;
  gap: 8px;
}
.vc-field__label {
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 4px;
}
.vc-field__cols {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.vc-field__cols pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: inherit;
  font-size: 12px;
  padding: 6px 8px;
  border-radius: var(--radius-sm, 6px);
  border: 1px solid var(--border);
  background: var(--sunken);
}
.vc-before {
  border-left: 3px solid var(--danger) !important;
}
.vc-after {
  border-left: 3px solid var(--success) !important;
}
</style>
