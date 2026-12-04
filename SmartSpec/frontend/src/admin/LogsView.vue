<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { ACTION_LABELS, LEVEL_LABELS, TARGET_LABELS, apiError, fmtDateTime } from './shared'
import { displayIp } from '@/work/auditLabels'

/** Nhật ký toàn hệ thống: tìm, lọc theo mức/loại/khoảng ngày, phân trang, xem chi tiết thay đổi, xuất CSV/JSON. */
const toast = useToast()
const route = useRoute()
const router = useRouter()
const PAGE = 50
const filters = ref({ q: '', level: '', target_type: '', from: '', to: '' })
// lọc theo một tài khoản (mở từ trang chi tiết người dùng: ?user_id=)
const userId = ref(typeof route.query.user_id === 'string' ? route.query.user_id : '')
const clearUser = () => { userId.value = ''; router.replace({ query: {} }); page.value = 1; load() }
const page = ref(1)
const result = ref(null)
const failure = ref(null)
const openId = ref(null)

const params = computed(() => {
  const p = { page: page.value, limit: PAGE }
  if (userId.value) p.user_id = userId.value
  for (const [k, v] of Object.entries(filters.value)) if (v) p[k] = v
  return p
})
async function load() {
  try {
    const { data } = await axiosClient.get('/api/logs', { params: params.value })
    result.value = data.data
    failure.value = null
  } catch (e) {
    failure.value = apiError(e, 'Không tải được nhật ký')
    result.value ??= { items: [], total: 0 }
  }
}
onMounted(load)
let timer
watch(filters, () => { clearTimeout(timer); timer = setTimeout(() => { page.value = 1; load() }, 300) }, { deep: true })
watch(page, load)

const pages = computed(() => Math.max(1, Math.ceil((result.value?.total ?? 0) / PAGE)))
const who = (l) => l.user_id?.name || l.user_id?.email || 'Hệ thống'
const reset = () => { filters.value = { q: '', level: '', target_type: '', from: '', to: '' } }
const hasDiff = (l) => l.details && (l.details.before != null || l.details.after != null)
const json = (v) => JSON.stringify(v, null, 2)

const exporting = ref(false)
async function exportAs(format) {
  exporting.value = true
  try {
    const p = { ...params.value, format }
    delete p.page
    delete p.limit
    const res = await axiosClient.get('/api/logs/export', { params: p, responseType: 'blob' })
    if (res.status === 204 || !res.data?.size) return toast.info('Không có nhật ký nào để xuất')
    const url = URL.createObjectURL(res.data)
    const a = Object.assign(document.createElement('a'), { href: url, download: `nhat-ky-${new Date().toISOString().slice(0, 10)}.${format}` })
    a.click()
    URL.revokeObjectURL(url)
  } catch (e) {
    toast.error(apiError(e, 'Không xuất được nhật ký'))
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Nhật ký</h1>
      <p>Đăng nhập, thay đổi tài khoản, dự án, đặc tả và thành viên.</p>
    </div>
    <div class="wk-row">
      <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :disabled="exporting" @click="exportAs('csv')">Xuất CSV</button>
      <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :disabled="exporting" @click="exportAs('json')">Xuất JSON</button>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <div v-if="userId" class="wk-row">
    <span class="ad-pill ink">Chỉ của một tài khoản<template v-if="result?.items?.[0]?.user_id?.email">: {{ result.items[0].user_id.email }}</template></span>
    <router-link class="ad-sub" :to="`/admin/users/${userId}`">Mở tài khoản</router-link>
    <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="clearUser">Bỏ lọc</button>
  </div>

  <div class="ad-toolbar">
    <input v-model="filters.q" type="search" placeholder="Tìm theo người, hành động, nội dung…" aria-label="Tìm trong nhật ký" />
    <select v-model="filters.level" aria-label="Mức"><option value="">Mọi mức</option><option v-for="(l, k) in LEVEL_LABELS" :key="k" :value="k">{{ l }}</option></select>
    <select v-model="filters.target_type" aria-label="Loại"><option value="">Mọi loại</option><option v-for="t in ['system', 'project', 'member', 'version', 'input', 'output', 'requirement_model']" :key="t" :value="t">{{ TARGET_LABELS[t] }}</option></select>
    <label class="wk-small wk-muted">Từ <input v-model="filters.from" type="date" /></label>
    <label class="wk-small wk-muted">đến <input v-model="filters.to" type="date" /></label>
    <button class="wk-link" type="button" @click="reset">Xoá lọc</button>
    <span class="ad-count">{{ result?.total ?? 0 }} dòng</span>
  </div>

  <div class="ad-table-wrap">
    <table class="ad-table">
      <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Nội dung</th><th>Mức</th></tr></thead>
      <tbody>
        <tr v-if="result === null"><td colspan="5" class="ad-empty">Đang tải…</td></tr>
        <tr v-else-if="!result.items.length"><td colspan="5" class="ad-empty">Không có nhật ký nào khớp.</td></tr>
        <template v-for="l in result?.items ?? []" :key="l._id">
          <tr style="cursor: pointer" @click="openId = openId === l._id ? null : l._id">
            <td style="white-space: nowrap">{{ fmtDateTime(l.created_at) }}</td>
            <td><div class="ad-person"><div><strong>{{ who(l) }}</strong><small v-if="l.user_id?.email && l.user_id?.name">{{ l.user_id.email }}</small></div></div></td>
            <td>{{ ACTION_LABELS[l.action] ?? l.action }} <span class="wk-muted wk-small">· {{ TARGET_LABELS[l.target_type] ?? l.target_type }}</span></td>
            <td>{{ l.details?.message || '—' }}</td>
            <td><span class="ad-pill" :class="{ bad: l.level === 'error', warn: l.level === 'warning' }">{{ LEVEL_LABELS[l.level] ?? l.level }}</span></td>
          </tr>
          <tr v-if="openId === l._id">
            <td colspan="5">
              <dl class="wk-facts wk-small">
                <dt>Mã nhật ký</dt><dd><code>{{ l._id }}</code></dd>
                <template v-if="l.project_id"><dt>Dự án</dt><dd><code>{{ l.project_id }}</code></dd></template>
                <template v-if="l.ip"><dt>IP</dt><dd>{{ displayIp(l.ip) }}</dd></template>
                <template v-if="l.user_agent"><dt>Trình duyệt</dt><dd>{{ l.user_agent }}</dd></template>
                <template v-if="l.performed_by_ai"><dt>Thực hiện</dt><dd>Bởi AI</dd></template>
              </dl>
              <div v-if="hasDiff(l)" class="wk-two" style="margin-top: 8px">
                <div><p class="wk-small wk-muted">Trước</p><pre class="ad-pre">{{ json(l.details.before) }}</pre></div>
                <div><p class="wk-small wk-muted">Sau</p><pre class="ad-pre">{{ json(l.details.after) }}</pre></div>
              </div>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>

  <div v-if="pages > 1" class="ad-pager">
    <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :disabled="page <= 1" @click="page--">Trước</button>
    <span>Trang {{ page }} / {{ pages }}</span>
    <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :disabled="page >= pages" @click="page++">Sau</button>
  </div>
</template>
