<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { getUserInfo } from '@/utils/authGuard'
import AiPolicyEditor from './AiPolicyEditor.vue'
import { PERIOD_LABELS, apiError, copyText, emptyPolicy, fmtCompact, fmtNumber, fmtUsd, hasRestriction, initials } from './shared'

/**
 * Người dùng: tìm, lọc, cấp tài khoản (mật khẩu tạm hiện một lần, đặt luôn giới hạn AI, số dự án tối đa, giá thuê bao), khoá/mở, đặt lại mật
 * khẩu, xoá; chọn nhiều để khoá/mở/xoá cùng lúc; mức dùng AI theo ngày/tuần/tháng của từng người. Bấm tên để xem chi tiết.
 * Máy chủ chặn tự khoá/xoá mình, bỏ quản trị viên cuối cùng, xoá người còn sở hữu dự án.
 */
const toast = useToast()
const myId = getUserInfo()?.id
const backend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

const users = ref(null)
const failure = ref(null)
const q = ref('')
const status = ref('')
const busy = ref({})
const selected = ref(new Set())
const secret = ref(null) // { email, password, emailed, kind }
const period = ref('month')
const usage = ref({})
const limitedOnly = ref(false)
const accounts = ref({}) // { [userId]: { maxProjects, monthlyPrice, projectsUsed } }
const billing = ref(null)

async function load() {
  try {
    const { data } = await axiosClient.get('/api/users')
    users.value = data.data
    failure.value = null
    selected.value = new Set([...selected.value].filter((id) => users.value.some((u) => u.id === id)))
  } catch (e) {
    failure.value = apiError(e, 'Không tải được danh sách người dùng')
    users.value ??= []
  }
}
async function loadUsage() {
  try {
    const { data } = await axiosClient.get('/api/admin/users-usage', { params: { period: period.value } })
    usage.value = data.data
  } catch (e) {
    usage.value = {}
    toast.error(apiError(e, 'Không tải được mức dùng AI'))
  }
}
async function loadAccounts() {
  try {
    const [{ data: a }, { data: b }] = await Promise.all([axiosClient.get('/api/admin/accounts'), axiosClient.get('/api/admin/billing')])
    accounts.value = Object.fromEntries(a.data.map((x) => [x.id, x]))
    billing.value = b.data
  } catch (e) {
    toast.error(apiError(e, 'Không tải được giới hạn dự án'))
  }
}
const acc = (u) => accounts.value[u.id] ?? { maxProjects: null, monthlyPrice: null, projectsUsed: u.owned_projects ?? 0 }
const full = (u) => acc(u).maxProjects !== null && acc(u).projectsUsed >= acc(u).maxProjects
onMounted(() => Promise.all([load(), loadUsage(), loadAccounts()]))
watch(period, loadUsage)
const use = (u) => usage.value[u.id] ?? { calls: 0, tokens: 0, costUsd: 0, runs: 0, tasks: 0, failed: 0, limited: false }

const shown = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return (users.value ?? []).filter(
    (u) =>
      (!needle || `${u.name ?? ''} ${u.email}`.toLowerCase().includes(needle)) &&
      (!status.value || u.status === status.value) &&
      (!limitedOnly.value || use(u).limited),
  )
})
const allChecked = computed(() => shown.value.length > 0 && shown.value.every((u) => selected.value.has(u.id)))
function toggleAll() {
  const next = new Set(selected.value)
  if (allChecked.value) shown.value.forEach((u) => next.delete(u.id))
  else shown.value.forEach((u) => u.id !== myId && next.add(u.id))
  selected.value = next
}
function toggle(id) {
  const next = new Set(selected.value)
  next.has(id) ? next.delete(id) : next.add(id)
  selected.value = next
}
const avatarOf = (u) => (u.avatar_url ? (u.avatar_url.startsWith('http') ? u.avatar_url : `${backend}${u.avatar_url}`) : null)
const broken = ref({})

async function act(u, fn, ok) {
  busy.value[u.id] = true
  try {
    const r = await fn()
    if (ok) toast.success(typeof ok === 'function' ? ok(r) : ok)
    await load()
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value[u.id] = false
  }
}
const setActive = async (u, active) => {
  if (!active && !await appConfirm(`Khoá tài khoản ${u.email}? Mọi phiên đăng nhập (web, VS Code, Công việc) bị đăng xuất ngay.`)) return
  act(u, () => axiosClient.patch(`/api/users/${u.id}/status`, { active }), active ? 'Đã mở khoá' : 'Đã khoá tài khoản')
}
const resetPassword = async (u) => {
  if (!await appConfirm(`Đặt lại mật khẩu cho ${u.email}? Người này bị đăng xuất và phải đổi mật khẩu ở lần đăng nhập tới.`)) return
  act(u, async () => {
    const { data } = await axiosClient.put(`/api/users/reset-password/${u.id}`)
    secret.value = { email: u.email, password: data.data.temporaryPassword, emailed: data.data.emailed, kind: 'reset' }
  }, 'Đã đặt lại mật khẩu')
}
const remove = async (u) => {
  if (!await appConfirm(`Xoá vĩnh viễn tài khoản ${u.email}? Không hoàn tác được.`)) return
  act(u, () => axiosClient.delete(`/api/users/${u.id}`), 'Đã xoá tài khoản')
}

async function bulk(action) {
  const ids = [...selected.value]
  const label = { activate: 'mở khoá', deactivate: 'khoá', delete: 'xoá vĩnh viễn' }[action]
  if (!await appConfirm(`${label[0].toUpperCase()}${label.slice(1)} ${ids.length} tài khoản?`)) return
  try {
    const { data } = await axiosClient.post('/api/users/bulk-action', { userIds: ids, action })
    const { done, skipped } = data.data
    toast[skipped ? 'warning' : 'success'](`Đã ${label} ${done} tài khoản${skipped ? `, bỏ qua ${skipped} (chính bạn, quản trị viên cuối hoặc còn sở hữu dự án)` : ''}`)
    selected.value = new Set()
    await load()
  } catch (e) {
    toast.error(apiError(e))
  }
}

// cấp tài khoản
const adding = ref(false)
const blank = () => ({ email: '', name: '', password: '', requirePasswordChange: true, sendWelcomeEmail: true, maxProjects: '', monthlyPrice: '' })
const form = ref(blank())
const withPolicy = ref(false)
const newPolicy = ref(emptyPolicy())
const projectChoices = ref([])
const saving = ref(false)
watch(withPolicy, async (on) => {
  if (!on || projectChoices.value.length) return
  try {
    const { data } = await axiosClient.get('/api/projects/admin/all')
    projectChoices.value = data.data.filter((p) => !p.isTrashed).map((p) => ({ id: p.id, name: p.name }))
  } catch (e) {
    toast.error(apiError(e, 'Không tải được danh sách dự án'))
  }
})
async function create() {
  saving.value = true
  try {
    const { maxProjects, monthlyPrice, ...body } = { ...form.value, email: form.value.email.trim() }
    if (!body.password) delete body.password
    const { data } = await axiosClient.post('/api/users', body)
    const u = data.data
    if (withPolicy.value && hasRestriction(newPolicy.value)) {
      try {
        await axiosClient.put(`/api/admin/users/${u.id}/ai-policy`, newPolicy.value)
      } catch (e) {
        toast.error(`Đã tạo tài khoản nhưng chưa lưu được giới hạn AI: ${apiError(e)}. Mở trang chi tiết để đặt lại.`)
      }
    }
    if (maxProjects !== '' || monthlyPrice !== '') {
      try {
        await axiosClient.put(`/api/admin/users/${u.id}/account`, { maxProjects: maxProjects === '' ? null : Number(maxProjects), monthlyPrice: monthlyPrice === '' ? null : Number(monthlyPrice) })
      } catch (e) {
        toast.error(`Đã tạo tài khoản nhưng chưa lưu được giới hạn dự án/giá: ${apiError(e)}. Mở trang chi tiết để đặt lại.`)
      }
    }
    if (u.temporaryPassword) secret.value = { email: u.email, password: u.temporaryPassword, emailed: u.emailed, kind: 'welcome' }
    else toast.success(u.emailed ? 'Đã tạo tài khoản và gửi email' : 'Đã tạo tài khoản')
    form.value = blank()
    newPolicy.value = emptyPolicy()
    withPolicy.value = false
    adding.value = false
    await Promise.all([load(), loadUsage(), loadAccounts()])
  } catch (e) {
    toast.error(apiError(e, 'Không tạo được tài khoản'))
  } finally {
    saving.value = false
  }
}

</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Người dùng</h1>
      <p>Cấp tài khoản, khoá/mở khoá, giới hạn AI và theo dõi mức dùng của từng người.</p>
    </div>
    <button class="wk-btn" type="button" @click="adding = !adding">
      <span class="material-symbols-outlined" style="font-size: 18px; vertical-align: -4px">person_add</span> Thêm người dùng
    </button>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <div v-if="secret" class="ad-secret" role="status">
    <span class="material-symbols-outlined">key</span>
    <span>Mật khẩu tạm của <strong>{{ secret.email }}</strong>:</span>
    <code>{{ secret.password }}</code>
    <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="copyText(secret.password, toast)">Chép</button>
    <span class="wk-small">{{ secret.emailed ? 'Đã gửi qua email.' : 'Chưa gửi được email: hãy chuyển cho người dùng.' }} Mật khẩu chỉ hiện một lần.</span>
    <button class="ad-icon-btn" type="button" aria-label="Đóng" @click="secret = null"><span class="material-symbols-outlined">close</span></button>
  </div>

  <form v-if="adding" class="ad-panel" @submit.prevent="create">
    <h2>Cấp tài khoản mới</h2>
    <div class="ad-form">
      <label>Email<input v-model="form.email" type="email" required autocomplete="off" /></label>
      <label>Họ tên<input v-model="form.name" type="text" placeholder="Mặc định lấy theo email" /></label>
      <label>Mật khẩu<input v-model="form.password" type="text" minlength="8" placeholder="Để trống: hệ thống tự sinh" autocomplete="new-password" /></label>
      <label>Số dự án tối đa
        <input v-model="form.maxProjects" type="number" min="0" max="1000" step="1" placeholder="Để trống: không giới hạn" />
        <small class="wk-muted">Tính cả dự án tự tạo và dự án được mời vào</small>
      </label>
      <label>Giá thuê bao / tháng ({{ billing?.currency ?? 'VND' }})
        <input v-model="form.monthlyPrice" type="number" min="0" step="any" :placeholder="billing ? `Để trống: giá mặc định ${fmtNumber(billing.defaultPrice)}` : 'Để trống: giá mặc định'" />
      </label>
    </div>
    <p class="wk-small wk-muted" style="margin: 0">Người dùng tự đăng nhập, tự tạo dự án hoặc nhận lời mời vào dự án của người khác, trong giới hạn số dự án ở trên.</p>
    <div class="wk-row">
      <label class="wk-check"><input v-model="form.requirePasswordChange" type="checkbox" /> Bắt đổi mật khẩu ở lần đăng nhập đầu</label>
      <label class="wk-check"><input v-model="form.sendWelcomeEmail" type="checkbox" /> Gửi email thông tin đăng nhập</label>
    </div>
    <label class="wk-check"><input v-model="withPolicy" type="checkbox" /> Đặt giới hạn AI ngay (bật/tắt AI, dự án được dùng, trần theo ngày/tuần/tháng)</label>
    <AiPolicyEditor v-if="withPolicy" v-model="newPolicy" :projects="projectChoices" compact />
    <div class="wk-row">
      <button class="wk-btn" type="submit" :disabled="saving">{{ saving ? 'Đang tạo…' : 'Tạo tài khoản' }}</button>
      <button class="wk-btn wk-btn-secondary" type="button" @click="adding = false">Huỷ</button>
    </div>
  </form>

  <div class="ad-toolbar">
    <input v-model="q" type="search" placeholder="Tìm theo tên hoặc email…" aria-label="Tìm người dùng" />
    <select v-model="status" aria-label="Lọc trạng thái"><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="INACTIVE">Bị khoá</option></select>
    <label class="wk-check"><input v-model="limitedOnly" type="checkbox" /> Chỉ người có giới hạn AI</label>
    <div class="ad-seg" role="group" aria-label="Kỳ thống kê mức dùng AI">
      <button v-for="(label, k) in PERIOD_LABELS" :key="k" type="button" :class="{ on: period === k }" :aria-pressed="period === k" @click="period = k">{{ label }}</button>
    </div>
    <span class="ad-count">{{ shown.length }} / {{ users?.length ?? 0 }} người</span>
  </div>

  <div v-if="selected.size" class="ad-bulk">
    <span>Đã chọn {{ selected.size }}</span>
    <button type="button" @click="bulk('activate')">Mở khoá</button>
    <button type="button" @click="bulk('deactivate')">Khoá</button>
    <button type="button" @click="bulk('delete')">Xoá</button>
    <button type="button" @click="selected = new Set()">Bỏ chọn</button>
  </div>

  <div class="ad-table-wrap">
    <table class="ad-table">
      <thead>
        <tr>
          <th class="check"><input type="checkbox" :checked="allChecked" aria-label="Chọn tất cả" @change="toggleAll" /></th>
          <th>Người dùng</th>
          <th>Trạng thái</th>
          <th class="num" title="Lệnh gọi AI thành công trong kỳ">Lệnh gọi AI</th>
          <th class="num">Token</th>
          <th class="num">Chi phí</th>
          <th class="num" title="Số lượt giao task cho AI trong kỳ">Task giao AI</th>
          <th class="num" title="Dự án đang làm việc (tự tạo + được chia sẻ) / số tối đa">Dự án</th>
          <th class="actions"><span class="sr-only">Thao tác</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="users === null"><td colspan="9" class="ad-empty">Đang tải…</td></tr>
        <tr v-else-if="!shown.length"><td colspan="9" class="ad-empty">Không có người dùng nào khớp.</td></tr>
        <template v-for="u in shown" :key="u.id">
          <tr>
            <td class="check"><input type="checkbox" :checked="selected.has(u.id)" :disabled="u.id === myId" :aria-label="`Chọn ${u.email}`" @change="toggle(u.id)" /></td>
            <td>
              <router-link :to="`/admin/users/${u.id}`" class="ad-person ad-user-link">
                <span class="ad-avatar">
                  <img v-if="avatarOf(u) && !broken[u.id]" :src="avatarOf(u)" alt="" @error="broken[u.id] = true" />
                  <template v-else>{{ initials(u.name, u.email) }}</template>
                </span>
                <div>
                  <strong>{{ u.name || '—' }}<template v-if="u.id === myId"> (bạn)</template></strong>
                  <small>{{ u.email }}</small>
                </div>
              </router-link>
            </td>
            <td>
              <div class="wk-row" style="gap: 4px">
                <span class="ad-pill" :class="u.status === 'ACTIVE' ? 'ok' : 'bad'">{{ u.status === 'ACTIVE' ? 'Hoạt động' : 'Bị khoá' }}</span>
                <span v-if="u.email_verified === false" class="ad-pill warn">Chưa xác thực email</span>
                <span v-if="u.must_change_password" class="ad-pill">Chờ đổi mật khẩu</span>
                <span v-if="use(u).limited" class="ad-pill warn" title="Có giới hạn AI riêng">Giới hạn AI</span>
              </div>
            </td>
            <td class="num">{{ fmtNumber(use(u).calls) }}<small v-if="use(u).failed" class="ad-sub" :title="`${use(u).failed} lượt lỗi hoặc bị chặn`"> +{{ use(u).failed }}</small></td>
            <td class="num">{{ fmtCompact(use(u).tokens) }}</td>
            <td class="num">{{ fmtUsd(use(u).costUsd) }}</td>
            <td class="num">{{ fmtNumber(use(u).runs) }}</td>
            <td class="num"><span :class="{ 'wk-error-line': full(u) }" :title="full(u) ? 'Đã đủ số dự án được phép' : ''">{{ acc(u).projectsUsed }}<span class="wk-muted"> / {{ acc(u).maxProjects ?? '∞' }}</span></span></td>
            <td class="actions">
              <button v-if="u.status === 'ACTIVE'" class="ad-icon-btn" type="button" title="Khoá tài khoản" :disabled="busy[u.id] || u.id === myId" @click="setActive(u, false)"><span class="material-symbols-outlined">lock</span></button>
              <button v-else class="ad-icon-btn" type="button" title="Mở khoá" :disabled="busy[u.id]" @click="setActive(u, true)"><span class="material-symbols-outlined">lock_open</span></button>
              <router-link class="ad-icon-btn" :to="`/admin/users/${u.id}`" title="Mức dùng và giới hạn AI"><span class="material-symbols-outlined">monitoring</span></router-link>
              <button class="ad-icon-btn" type="button" title="Đặt lại mật khẩu" :disabled="busy[u.id] || u.provider === 'GOOGLE'" @click="resetPassword(u)"><span class="material-symbols-outlined">password</span></button>
              <button class="ad-icon-btn danger" type="button" title="Xoá tài khoản" :disabled="busy[u.id] || u.id === myId" @click="remove(u)"><span class="material-symbols-outlined">delete</span></button>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.ad-user-link { color: inherit; }
.ad-user-link:hover { text-decoration: none; }
.ad-user-link:hover strong { text-decoration: underline; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>
