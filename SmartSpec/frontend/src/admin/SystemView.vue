<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { appConfirm } from '@/utils/dialog'
import { apiError, fmtDateTime, fromNow } from './shared'

/**
 * Hệ thống: tình trạng các dịch vụ (tự làm mới 30 giây), thông báo chung cho người dùng (dải băng trên đầu web),
 * lỗi JavaScript trên trình duyệt người dùng (gộp theo loại).
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()
const TABS = [
  ['health', 'Tình trạng'],
  ['announcements', 'Thông báo chung'],
  ['errors', 'Lỗi giao diện'],
]
const tab = ref(TABS.some(([k]) => k === route.query.tab) ? route.query.tab : 'health')
watch(tab, (v) => {
  router.replace({ query: { ...route.query, tab: v } })
  load()
})

// ---------------------------------------------------------------- tình trạng
const health = ref(null)
const loadingHealth = ref(false)
const STATUS = { up: { label: 'Hoạt động', cls: 'ok' }, down: { label: 'Lỗi', cls: 'bad' }, off: { label: 'Tắt', cls: '' } }
async function loadHealth() {
  loadingHealth.value = true
  try {
    health.value = (await axiosClient.get('/api/system/admin/health')).data.data
  } catch (e) {
    toast.error(apiError(e, 'Không tải được tình trạng hệ thống'))
  } finally {
    loadingHealth.value = false
  }
}
const downCount = computed(() => health.value?.checks.filter((c) => c.status === 'down').length ?? 0)
const uptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return [d && `${d} ngày`, h && `${h} giờ`, `${m} phút`].filter(Boolean).join(' ')
}

// ---------------------------------------------------------------- thông báo chung
const announcements = ref([])
const plans = ref([])
const blank = () => ({ id: null, title: '', body: '', level: 'info', planIds: [], startsAt: '', endsAt: '', active: true })
const form = ref(blank())
const saving = ref(false)
const LEVELS = { info: 'Thông tin', warning: 'Cảnh báo', success: 'Tin vui' }
const toLocal = (v) => (v ? new Date(new Date(v).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
async function loadAnnouncements() {
  try {
    const [a, p] = await Promise.all([axiosClient.get('/api/system/admin/announcements'), axiosClient.get('/api/admin/plans').catch(() => null)])
    announcements.value = a.data.data
    plans.value = p?.data?.data?.plans ?? []
  } catch (e) {
    toast.error(apiError(e, 'Không tải được thông báo'))
  }
}
function edit(a) {
  form.value = { ...a, planIds: [...a.planIds], startsAt: toLocal(a.startsAt), endsAt: toLocal(a.endsAt) }
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
async function save() {
  saving.value = true
  try {
    const body = { ...form.value, startsAt: form.value.startsAt ? new Date(form.value.startsAt).toISOString() : null, endsAt: form.value.endsAt ? new Date(form.value.endsAt).toISOString() : null }
    if (form.value.id) await axiosClient.patch(`/api/system/admin/announcements/${form.value.id}`, body)
    else await axiosClient.post('/api/system/admin/announcements', body)
    toast.success(form.value.id ? 'Đã lưu thông báo' : 'Đã đăng thông báo')
    form.value = blank()
    loadAnnouncements()
  } catch (e) {
    toast.error(apiError(e, 'Không lưu được thông báo'))
  } finally {
    saving.value = false
  }
}
async function toggleActive(a) {
  try {
    await axiosClient.patch(`/api/system/admin/announcements/${a.id}`, { active: !a.active })
    loadAnnouncements()
  } catch (e) {
    toast.error(apiError(e))
  }
}
async function remove(a) {
  if (!(await appConfirm(`Xoá thông báo "${a.title}"?`, { confirmLabel: 'Xoá', danger: true }))) return
  try {
    await axiosClient.delete(`/api/system/admin/announcements/${a.id}`)
    if (form.value.id === a.id) form.value = blank()
    loadAnnouncements()
  } catch (e) {
    toast.error(apiError(e))
  }
}
function phase(a) {
  const now = Date.now()
  if (!a.active) return { label: 'Đã tắt', cls: '' }
  if (new Date(a.startsAt).getTime() > now) return { label: 'Đã hẹn giờ', cls: 'warn' }
  if (a.endsAt && new Date(a.endsAt).getTime() <= now) return { label: 'Đã hết hạn', cls: '' }
  return { label: 'Đang hiện', cls: 'ok' }
}
const planName = (id) => plans.value.find((p) => (p.id ?? p._id) === id)?.name ?? 'Gói đã xoá'

// ---------------------------------------------------------------- lỗi giao diện
const errors = ref([])
const openError = ref(null)
const SOURCES = { error: 'Lỗi chạy', promise: 'Promise', vue: 'Thành phần Vue' }
async function loadErrors() {
  try {
    errors.value = (await axiosClient.get('/api/system/admin/client-errors')).data.data
  } catch (e) {
    toast.error(apiError(e, 'Không tải được lỗi giao diện'))
  }
}
async function clearError(id) {
  if (id === 'all' && !(await appConfirm('Xoá toàn bộ danh sách lỗi giao diện?', { confirmLabel: 'Xoá hết', danger: true }))) return
  try {
    await axiosClient.delete(`/api/system/admin/client-errors/${id}`)
    errors.value = id === 'all' ? [] : errors.value.filter((e) => e.id !== id)
  } catch (e) {
    toast.error(apiError(e))
  }
}

function load() {
  if (tab.value === 'health') loadHealth()
  else if (tab.value === 'announcements') loadAnnouncements()
  else loadErrors()
}
let timer = null
onMounted(() => {
  load()
  timer = setInterval(() => tab.value === 'health' && !document.hidden && loadHealth(), 30000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Hệ thống</h1>
      <p>Tình trạng dịch vụ, thông báo gửi tới mọi người dùng và lỗi giao diện người dùng gặp phải.</p>
    </div>
    <div class="ad-seg" role="tablist" aria-label="Mục">
      <button v-for="[k, label] in TABS" :key="k" type="button" role="tab" :aria-selected="tab === k" :class="{ on: tab === k }" @click="tab = k">{{ label }}</button>
    </div>
  </header>

  <!-- tình trạng -->
  <template v-if="tab === 'health'">
    <section class="wk-card">
      <div class="sy-head">
        <h2>
          Dịch vụ
          <span v-if="health" class="ad-pill" :class="downCount ? 'bad' : 'ok'">{{ downCount ? `${downCount} dịch vụ lỗi` : 'Mọi dịch vụ hoạt động' }}</span>
        </h2>
        <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :disabled="loadingHealth" @click="loadHealth">
          <span class="material-symbols-outlined">refresh</span> Làm mới
        </button>
      </div>
      <p v-if="!health" class="ad-empty">Đang kiểm tra…</p>
      <ul v-else class="sy-checks">
        <li v-for="c in health.checks" :key="c.id">
          <span class="sy-dot" :class="c.status" aria-hidden="true"></span>
          <strong>{{ c.label }}</strong>
          <span class="ad-pill" :class="STATUS[c.status].cls">{{ STATUS[c.status].label }}</span>
          <span v-if="c.ms !== undefined" class="sy-muted">{{ c.ms }} ms</span>
          <span v-if="c.detail" class="sy-muted sy-detail">{{ c.detail }}</span>
        </li>
      </ul>
      <p v-if="health" class="sy-muted sy-proc">
        Lõi chạy {{ uptime(health.process.uptimeSec) }} · bộ nhớ {{ health.process.rssMb }} MB (heap {{ health.process.heapMb }} MB) · Node {{ health.process.node }} ·
        chế độ {{ health.process.mode === 'core' ? 'Lõi' : 'Bridge' }} · tự làm mới mỗi 30 giây
      </p>
    </section>
    <section v-if="health" class="wk-card">
      <h2>Lỗi máy chủ (500) trong 24 giờ: {{ health.serverErrors.total24h }}</h2>
      <p class="sy-muted">Chỉ của bản Lõi đang trả lời trang này, tính từ lần khởi động gần nhất.</p>
      <p v-if="!health.serverErrors.groups.length" class="ad-empty">Không có lỗi nào.</p>
      <div v-else class="ad-table-wrap">
        <table class="ad-table">
          <thead><tr><th>Đường dẫn</th><th>Số lần</th><th>Gần nhất</th><th>Thông điệp</th></tr></thead>
          <tbody>
            <tr v-for="g in health.serverErrors.groups" :key="g.method + g.path">
              <td data-no-i18n><code>{{ g.method }} {{ g.path }}</code></td>
              <td>{{ g.count }}</td>
              <td>{{ fromNow(g.last) }}</td>
              <td class="sy-muted" data-no-i18n>{{ g.message }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </template>

  <!-- thông báo chung -->
  <template v-else-if="tab === 'announcements'">
    <section class="wk-card">
      <h2>{{ form.id ? 'Sửa thông báo' : 'Đăng thông báo mới' }}</h2>
      <form class="sy-form" @submit.prevent="save">
        <label class="sy-wide">Tiêu đề <input v-model="form.title" class="ad-input" maxlength="160" required placeholder="Ví dụ: Bảo trì hệ thống 22:00 tối nay" /></label>
        <label class="sy-wide">Nội dung <textarea v-model="form.body" class="ad-input" rows="2" maxlength="1000" placeholder="Không bắt buộc"></textarea></label>
        <label>Mức
          <select v-model="form.level" class="ad-input">
            <option v-for="(label, k) in LEVELS" :key="k" :value="k">{{ label }}</option>
          </select>
        </label>
        <label>Bắt đầu <input v-model="form.startsAt" class="ad-input" type="datetime-local" /></label>
        <label>Kết thúc <input v-model="form.endsAt" class="ad-input" type="datetime-local" /></label>
        <fieldset class="sy-wide sy-plans">
          <legend>Gửi tới</legend>
          <span class="sy-muted">Không chọn gói nào = mọi người dùng.</span>
          <label v-for="p in plans" :key="p.id ?? p._id" class="sy-check"><input v-model="form.planIds" type="checkbox" :value="p.id ?? p._id" /> {{ p.name }}</label>
        </fieldset>
        <div class="sy-wide sy-actions">
          <label class="sy-check"><input v-model="form.active" type="checkbox" /> Bật</label>
          <button v-if="form.id" class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="form = blank()">Huỷ sửa</button>
          <button class="wk-btn wk-btn-primary wk-btn-small" type="submit" :disabled="saving || !form.title.trim()">{{ form.id ? 'Lưu' : 'Đăng' }}</button>
        </div>
      </form>
    </section>
    <section class="wk-card">
      <h2>Đã đăng</h2>
      <p v-if="!announcements.length" class="ad-empty">Chưa có thông báo nào.</p>
      <ul v-else class="sy-list">
        <li v-for="a in announcements" :key="a.id">
          <div>
            <strong data-no-i18n>{{ a.title }}</strong>
            <span class="ad-pill" :class="phase(a).cls">{{ phase(a).label }}</span>
            <span class="ad-pill">{{ LEVELS[a.level] }}</span>
            <p v-if="a.body" class="sy-muted" data-no-i18n>{{ a.body }}</p>
            <small class="sy-muted">
              {{ fmtDateTime(a.startsAt) }} → {{ a.endsAt ? fmtDateTime(a.endsAt) : 'không hết hạn' }} ·
              {{ a.planIds.length ? a.planIds.map(planName).join(', ') : 'Mọi người dùng' }}
            </small>
          </div>
          <div class="wk-row">
            <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="toggleActive(a)">{{ a.active ? 'Tắt' : 'Bật' }}</button>
            <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="edit(a)">Sửa</button>
            <button class="ad-icon-btn" type="button" aria-label="Xoá" @click="remove(a)"><span class="material-symbols-outlined">delete</span></button>
          </div>
        </li>
      </ul>
    </section>
  </template>

  <!-- lỗi giao diện -->
  <section v-else class="wk-card">
    <div class="sy-head">
      <h2>Lỗi JavaScript trên trình duyệt người dùng</h2>
      <div class="wk-row">
        <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="loadErrors"><span class="material-symbols-outlined">refresh</span> Làm mới</button>
        <button v-if="errors.length" class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="clearError('all')">Xoá hết</button>
      </div>
    </div>
    <p class="sy-muted">Gộp theo loại lỗi; mỗi người gửi tối đa 3 lần cho một lỗi trong một phiên. Lỗi mạng/HTTP không tính.</p>
    <p v-if="!errors.length" class="ad-empty">Chưa ghi nhận lỗi nào.</p>
    <div v-else class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th>Lỗi</th><th>Loại</th><th>Số lần</th><th>Người gặp</th><th>Trang</th><th>Gần nhất</th><th></th></tr></thead>
        <tbody>
          <template v-for="e in errors" :key="e.id">
            <tr class="sy-row" @click="openError = openError === e.id ? null : e.id">
              <td data-no-i18n><code>{{ e.message }}</code></td>
              <td>{{ SOURCES[e.source] || e.source }}</td>
              <td>{{ e.count }}</td>
              <td>{{ e.users }}</td>
              <td class="sy-muted" data-no-i18n>{{ e.page || '—' }}</td>
              <td>{{ fromNow(e.lastAt) }}</td>
              <td><button class="ad-icon-btn" type="button" title="Đã sửa, bỏ khỏi danh sách" aria-label="Bỏ khỏi danh sách" @click.stop="clearError(e.id)"><span class="material-symbols-outlined">done</span></button></td>
            </tr>
            <tr v-if="openError === e.id">
              <td colspan="7">
                <pre class="ad-pre sy-stack" data-no-i18n>{{ e.stack || '(không có stack)' }}</pre>
                <small class="sy-muted" data-no-i18n>Lần đầu {{ fmtDateTime(e.firstAt) }} · {{ e.agent }}</small>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
h2 { font-size: 15px; margin: 0 0 10px; display: flex; align-items: center; gap: 8px; }
.sy-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.sy-head h2 { margin: 0; }
.sy-muted { color: var(--muted); font-size: 12.5px; }
.sy-checks { list-style: none; margin: 12px 0 0; padding: 0; display: flex; flex-direction: column; }
.sy-checks li { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 2px; border-top: 1px solid var(--border); }
.sy-checks li:first-child { border-top: 0; }
.sy-checks strong { min-width: 170px; font-weight: 600; font-size: 14px; }
.sy-detail { flex-basis: 100%; padding-left: 20px; }
.sy-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--muted); flex: none; }
.sy-dot.up { background: var(--success); box-shadow: 0 0 0 3px var(--success-soft); }
.sy-dot.down { background: var(--danger); box-shadow: 0 0 0 3px var(--danger-soft); }
.sy-proc { margin: 10px 0 0; }
.sy-form { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.sy-form label { display: flex; flex-direction: column; gap: 5px; font-size: 13px; color: var(--muted); }
.sy-wide { grid-column: 1 / -1; }
.sy-plans { border: 1px solid var(--border); border-radius: 10px; padding: 8px 12px 10px; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; }
.sy-plans legend { font-size: 13px; color: var(--muted); padding: 0 4px; }
.sy-form .sy-check, .sy-check { flex-direction: row; align-items: center; gap: 6px; color: var(--text); font-size: 13px; }
.sy-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; }
.sy-actions .sy-check { margin-right: auto; }
.sy-list { list-style: none; margin: 0; padding: 0; }
.sy-list li { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 12px 0; border-top: 1px solid var(--border); }
.sy-list li:first-child { border-top: 0; }
.sy-list li > div:first-child { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; }
.sy-list p { flex-basis: 100%; margin: 2px 0; white-space: pre-wrap; }
.sy-list small { flex-basis: 100%; }
.sy-row { cursor: pointer; }
.sy-row code { white-space: normal; overflow-wrap: anywhere; }
.sy-stack { max-height: 260px; overflow: auto; font-size: 11.5px; margin: 0 0 6px; }
@media (max-width: 760px) { .sy-form { grid-template-columns: 1fr; } }
</style>
