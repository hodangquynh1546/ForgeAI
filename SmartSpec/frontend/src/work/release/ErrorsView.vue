<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import { formatDateTime } from '../labels'
import { apiError, ERROR_STATUS } from './labels'

/**
 * Tab "Lỗi bản deploy" (Cổng 5): lỗi do ứng dụng đã deploy gửi về bằng khoá dự án, gom theo dấu vân tay. Tạo Bug ở
 * mục Công việc (tay hoặc tự động khi có lỗi mới / lỗi tái phát), bỏ qua hoặc đánh dấu đã sửa (gặp lại → mở lại).
 */
const { ssId, issueLink } = useWork()
const toast = useToast()
const base = computed(() => `/api/deploy/projects/${ssId.value}`)
const filter = ref('OPEN')
const errors = ref(null)
const settings = ref(null)
const failure = ref(null)
const openId = ref(null)

async function load() {
  try {
    const [e, s] = await Promise.all([
      axiosClient.get(`${base.value}/errors`, { params: { status: filter.value || undefined } }),
      settings.value ? Promise.resolve(null) : axiosClient.get(`${base.value}/settings`),
    ])
    errors.value = e.data.data
    if (s) settings.value = s.data.data
    failure.value = null
  } catch (e) {
    failure.value = apiError(e, 'Không tải được lỗi')
    errors.value ??= []
  }
}
onMounted(load)
watch(filter, () => { errors.value = null; load() })

const busy = ref({})
async function act(g, fn, ok) {
  busy.value[g._id] = true
  try { await fn(); if (ok) toast.success(ok); await load() } catch (e) { toast.error(apiError(e)) } finally { busy.value[g._id] = false }
}
const createBug = (g) => act(g, () => axiosClient.post(`${base.value}/errors/${g._id}/bug`), 'Đã tạo Bug')
const setStatus = (g, status) => act(g, () => axiosClient.put(`${base.value}/errors/${g._id}/status`, { status }))

async function toggleAuto() {
  try {
    const { data } = await axiosClient.put(`${base.value}/settings`, { auto_bug: !settings.value.auto_bug })
    settings.value = { ...settings.value, auto_bug: data.data.auto_bug }
  } catch (e) {
    toast.error(apiError(e))
  }
}
async function rotate() {
  if (!await appConfirm('Đổi khoá dự án? Ứng dụng đã deploy và secret FORGEAI_KEY trong CI phải cập nhật khoá mới.')) return
  try {
    const { data } = await axiosClient.post(`${base.value}/settings/rotate-key`)
    settings.value = { ...settings.value, ingest_key: data.data.ingest_key }
  } catch (e) {
    toast.error(apiError(e))
  }
}
const keyShown = ref(false)
const snippet = computed(() => settings.value && `<script>
// ForgeAI: gửi lỗi của bản đã deploy về dự án (đặt sớm nhất trong trang)
(function () {
  var KEY = '${settings.value.ingest_key ?? '<khoá dự án>'}', URL = '${settings.value.ingestUrl}/errors?key=' + KEY
  var RELEASE = '0.1.0', ENV = 'preview'
  function send(e) {
    var body = JSON.stringify({ message: String(e && e.message || e), type: e && e.name, stack: e && e.stack,
      release: RELEASE, environment: ENV, url: location.href, userAgent: navigator.userAgent })
    navigator.sendBeacon ? navigator.sendBeacon(URL, body) : fetch(URL, { method: 'POST', body: body, keepalive: true })
  }
  addEventListener('error', function (ev) { send(ev.error || ev.message) })
  addEventListener('unhandledrejection', function (ev) { send(ev.reason) })
})()
<` + '/script>')
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast.info('Đã chép') } catch { /* trình duyệt chặn */ }
}
</script>

<template>
  <div class="wk-stack">
    <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

    <section class="wk-card wk-stack">
      <div class="wk-between">
        <h2>Lỗi từ bản deploy</h2>
        <div class="wk-segmented" role="group" aria-label="Lọc theo trạng thái">
          <button v-for="(label, key) in { OPEN: 'Đang mở', RESOLVED: 'Đã sửa', IGNORED: 'Bỏ qua', '': 'Tất cả' }" :key="key" type="button" :class="{ on: filter === key }" @click="filter = key">{{ label }}</button>
        </div>
      </div>
      <label v-if="settings" class="wk-row wk-small">
        <input type="checkbox" :checked="settings.auto_bug" @change="toggleAuto" />
        Tự tạo Bug khi có lỗi mới hoặc lỗi đã sửa xuất hiện lại (thay mặt chủ dự án)
      </label>
      <p v-if="errors === null" class="wk-muted">Đang tải…</p>
      <p v-else-if="!errors.length" class="wk-muted wk-small">Không có lỗi nào{{ filter ? ` ở trạng thái "${ERROR_STATUS[filter]}"` : '' }}.</p>
      <ul v-else class="er-list">
        <li v-for="g in errors" :key="g._id" class="er-item">
          <div class="wk-between">
            <button type="button" class="er-title" :aria-expanded="openId === g._id" @click="openId = openId === g._id ? null : g._id">
              <strong>{{ g.type ? `${g.type}: ` : '' }}{{ g.message }}</strong>
            </button>
            <span class="wk-row er-actions">
              <router-link v-if="g.bug" :to="issueLink(g.bug.issue_id)" class="wk-small">{{ g.bug.key ?? 'Bug' }}</router-link>
              <button v-else class="wk-btn wk-btn-small" type="button" :disabled="busy[g._id]" @click="createBug(g)">Tạo Bug</button>
              <button v-if="g.status !== 'RESOLVED'" class="wk-link" type="button" :disabled="busy[g._id]" @click="setStatus(g, 'RESOLVED')">Đã sửa</button>
              <button v-if="g.status === 'OPEN'" class="wk-link" type="button" :disabled="busy[g._id]" @click="setStatus(g, 'IGNORED')">Bỏ qua</button>
              <button v-if="g.status !== 'OPEN'" class="wk-link" type="button" :disabled="busy[g._id]" @click="setStatus(g, 'OPEN')">Mở lại</button>
            </span>
          </div>
          <p class="wk-small wk-muted">
            {{ g.count }} lần · gần nhất {{ formatDateTime(g.last_seen) }} · lần đầu {{ formatDateTime(g.first_seen) }}
            <template v-if="g.environment"> · {{ g.environment }}</template><template v-if="g.release"> · bản {{ g.release }}</template>
            · <span class="wk-chip">{{ ERROR_STATUS[g.status] }}</span>
          </p>
          <div v-if="openId === g._id" class="wk-stack">
            <pre v-if="g.stack" class="er-code">{{ g.stack }}</pre>
            <ul class="wk-small er-samples">
              <li v-for="(s, i) in [...g.samples].reverse()" :key="i">{{ formatDateTime(s.at) }} · {{ s.url ?? '—' }}<template v-if="s.release"> · {{ s.release }}</template></li>
            </ul>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="settings" class="wk-card wk-stack">
      <h2>Nối ứng dụng đã deploy</h2>
      <p class="wk-small wk-muted">Ứng dụng gửi lỗi tới <code>{{ settings.ingestUrl }}/errors</code> kèm khoá dự án (header <code>X-ForgeAI-Key</code> hoặc <code>?key=</code>). Khoá chỉ ghi được lỗi và trạng thái deploy của dự án này.</p>
      <div v-if="settings.ingest_key" class="wk-row">
        <code>{{ keyShown ? settings.ingest_key : 'fik_••••••••' }}</code>
        <button class="wk-link" type="button" @click="keyShown = !keyShown">{{ keyShown ? 'Ẩn' : 'Hiện' }}</button>
        <button class="wk-link" type="button" @click="copy(settings.ingest_key)">Chép khoá</button>
        <button class="wk-link" type="button" @click="rotate">Đổi khoá</button>
      </div>
      <p v-else class="wk-small wk-muted">Chỉ chủ dự án xem được khoá.</p>
      <details>
        <summary class="wk-small">Đoạn mã cho ứng dụng web</summary>
        <pre class="er-code">{{ snippet }}</pre>
        <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="copy(snippet)">Chép đoạn mã</button>
      </details>
      <details>
        <summary class="wk-small">Gửi từ máy chủ / CI khác</summary>
        <pre class="er-code">curl -X POST {{ settings.ingestUrl }}/errors -H "X-ForgeAI-Key: $FORGEAI_KEY" -H "Content-Type: application/json" \
  -d '{"message":"Payment failed","type":"Error","stack":"…","environment":"production","release":"1.2.0"}'

# CI khác báo một lần deploy:
curl -X POST {{ settings.ingestUrl }}/deployments -H "X-ForgeAI-Key: $FORGEAI_KEY" -H "Content-Type: application/json" \
  -d '{"environment":"staging","ref":"main","sha":"…","status":"SUCCESS","url":"https://staging.example.com","version":"1.2.0"}'</pre>
      </details>
    </section>
  </div>
</template>

<style scoped>
.er-list { list-style: none; margin: 0; padding: 0; }
.er-item { border-top: 1px solid var(--border); padding: 10px 0; }
.er-item:first-child { border-top: none; }
.er-title { background: none; border: none; padding: 0; cursor: pointer; color: var(--text); font: inherit; text-align: left; word-break: break-word; }
.er-actions { flex-shrink: 0; }
.er-code { margin: 0; padding: 10px; background: var(--sunken); border-radius: var(--radius-sm); font-size: 12px; white-space: pre-wrap; overflow: auto; max-height: 300px; }
.er-samples { margin: 0; padding-left: 18px; }
</style>
