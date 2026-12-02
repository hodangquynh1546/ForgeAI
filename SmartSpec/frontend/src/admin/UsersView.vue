<script setup>
import { computed, onMounted, ref } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { getUserInfo } from '@/utils/authGuard'
import { ACTION_LABELS, apiError, copyText, fmtDate, fmtDateTime, fromNow, initials } from './shared'

/**
 * Người dùng: tìm, lọc, cấp tài khoản (mật khẩu tạm hiện một lần), đổi vai trò, khoá/mở, đặt lại mật khẩu, xoá; chọn nhiều để
 * khoá/mở/xoá cùng lúc. Máy chủ chặn tự khoá/xoá mình, bỏ quản trị viên cuối cùng, xoá người còn sở hữu dự án.
 */
const toast = useToast()
const myId = getUserInfo()?.id
const backend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

const users = ref(null)
const failure = ref(null)
const q = ref('')
const role = ref('')
const status = ref('')
const busy = ref({})
const selected = ref(new Set())
const secret = ref(null) // { email, password, emailed, kind }
const openId = ref(null)
const activity = ref({})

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
onMounted(load)

const shown = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return (users.value ?? []).filter(
    (u) =>
      (!needle || `${u.name ?? ''} ${u.email}`.toLowerCase().includes(needle)) &&
      (!role.value || u.system_role === role.value) &&
      (!status.value || u.status === status.value),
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
const setRole = (u, r) => {
  const msg = r === 'ADMIN' ? `Cấp quyền quản trị cho ${u.email}?` : `Bỏ quyền quản trị của ${u.email}?`
  if (!window.confirm(`${msg} Người này sẽ phải đăng nhập lại.`)) return
  act(u, () => axiosClient.patch(`/api/users/${u.id}`, { system_role: r }), r === 'ADMIN' ? 'Đã cấp quyền quản trị' : 'Đã bỏ quyền quản trị')
}
const setActive = (u, active) => {
  if (!active && !window.confirm(`Khoá tài khoản ${u.email}? Mọi phiên đăng nhập (web, VS Code, Công việc) bị đăng xuất ngay.`)) return
  act(u, () => axiosClient.patch(`/api/users/${u.id}/status`, { active }), active ? 'Đã mở khoá' : 'Đã khoá tài khoản')
}
const resetPassword = (u) => {
  if (!window.confirm(`Đặt lại mật khẩu cho ${u.email}? Người này bị đăng xuất và phải đổi mật khẩu ở lần đăng nhập tới.`)) return
  act(u, async () => {
    const { data } = await axiosClient.put(`/api/users/reset-password/${u.id}`)
    secret.value = { email: u.email, password: data.data.temporaryPassword, emailed: data.data.emailed, kind: 'reset' }
  }, 'Đã đặt lại mật khẩu')
}
const remove = (u) => {
  if (!window.confirm(`Xoá vĩnh viễn tài khoản ${u.email}? Không hoàn tác được.`)) return
  act(u, () => axiosClient.delete(`/api/users/${u.id}`), 'Đã xoá tài khoản')
}

async function bulk(action) {
  const ids = [...selected.value]
  const label = { activate: 'mở khoá', deactivate: 'khoá', delete: 'xoá vĩnh viễn' }[action]
  if (!window.confirm(`${label[0].toUpperCase()}${label.slice(1)} ${ids.length} tài khoản?`)) return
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
const blank = () => ({ email: '', name: '', system_role: 'PARTICIPANT', password: '', requirePasswordChange: true, sendWelcomeEmail: true })
const form = ref(blank())
const saving = ref(false)
async function create() {
  saving.value = true
  try {
    const body = { ...form.value, email: form.value.email.trim() }
    if (!body.password) delete body.password
    const { data } = await axiosClient.post('/api/users', body)
    const u = data.data
    if (u.temporaryPassword) secret.value = { email: u.email, password: u.temporaryPassword, emailed: u.emailed, kind: 'welcome' }
    else toast.success(u.emailed ? 'Đã tạo tài khoản và gửi email' : 'Đã tạo tài khoản')
    form.value = blank()
    adding.value = false
    await load()
  } catch (e) {
    toast.error(apiError(e, 'Không tạo được tài khoản'))
  } finally {
    saving.value = false
  }
}

async function toggleActivity(u) {
  openId.value = openId.value === u.id ? null : u.id
  if (openId.value && !activity.value[u.id]) {
    try {
      const { data } = await axiosClient.get('/api/logs', { params: { user_id: u.id, limit: 10 } })
      activity.value = { ...activity.value, [u.id]: data.data.items }
    } catch (e) {
      activity.value = { ...activity.value, [u.id]: [] }
      toast.error(apiError(e))
    }
  }
}
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Người dùng</h1>
      <p>Cấp tài khoản, phân quyền, khoá và đặt lại mật khẩu.</p>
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
      <label>Vai trò
        <select v-model="form.system_role"><option value="PARTICIPANT">Người dùng</option><option value="ADMIN">Quản trị viên</option></select>
      </label>
      <label>Mật khẩu<input v-model="form.password" type="text" minlength="8" placeholder="Để trống: hệ thống tự sinh" autocomplete="new-password" /></label>
    </div>
    <div class="wk-row">
      <label class="wk-check"><input v-model="form.requirePasswordChange" type="checkbox" /> Bắt đổi mật khẩu ở lần đăng nhập đầu</label>
      <label class="wk-check"><input v-model="form.sendWelcomeEmail" type="checkbox" /> Gửi email thông tin đăng nhập</label>
    </div>
    <div class="wk-row">
      <button class="wk-btn" type="submit" :disabled="saving">{{ saving ? 'Đang tạo…' : 'Tạo tài khoản' }}</button>
      <button class="wk-btn wk-btn-secondary" type="button" @click="adding = false">Huỷ</button>
    </div>
  </form>

  <div class="ad-toolbar">
    <input v-model="q" type="search" placeholder="Tìm theo tên hoặc email…" aria-label="Tìm người dùng" />
    <select v-model="role" aria-label="Lọc vai trò"><option value="">Mọi vai trò</option><option value="ADMIN">Quản trị viên</option><option value="PARTICIPANT">Người dùng</option></select>
    <select v-model="status" aria-label="Lọc trạng thái"><option value="">Mọi trạng thái</option><option value="ACTIVE">Đang hoạt động</option><option value="INACTIVE">Bị khoá</option></select>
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
          <th>Vai trò</th>
          <th>Trạng thái</th>
          <th class="num">Dự án sở hữu</th>
          <th>Ngày tạo</th>
          <th class="actions"><span class="sr-only">Thao tác</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="users === null"><td colspan="7" class="ad-empty">Đang tải…</td></tr>
        <tr v-else-if="!shown.length"><td colspan="7" class="ad-empty">Không có người dùng nào khớp.</td></tr>
        <template v-for="u in shown" :key="u.id">
          <tr>
            <td class="check"><input type="checkbox" :checked="selected.has(u.id)" :disabled="u.id === myId" :aria-label="`Chọn ${u.email}`" @change="toggle(u.id)" /></td>
            <td>
              <button type="button" class="ad-person" style="background: none; border: none; padding: 0; cursor: pointer; text-align: left" :aria-expanded="openId === u.id" @click="toggleActivity(u)">
                <span class="ad-avatar">
                  <img v-if="avatarOf(u) && !broken[u.id]" :src="avatarOf(u)" alt="" @error="broken[u.id] = true" />
                  <template v-else>{{ initials(u.name, u.email) }}</template>
                </span>
                <div>
                  <strong>{{ u.name || '—' }}<template v-if="u.id === myId"> (bạn)</template></strong>
                  <small>{{ u.email }}</small>
                </div>
              </button>
            </td>
            <td><span class="ad-pill" :class="{ ink: u.system_role === 'ADMIN' }">{{ u.system_role === 'ADMIN' ? 'Quản trị viên' : 'Người dùng' }}</span></td>
            <td>
              <div class="wk-row" style="gap: 4px">
                <span class="ad-pill" :class="u.status === 'ACTIVE' ? 'ok' : 'bad'">{{ u.status === 'ACTIVE' ? 'Hoạt động' : 'Bị khoá' }}</span>
                <span v-if="u.email_verified === false" class="ad-pill warn">Chưa xác thực email</span>
                <span v-if="u.must_change_password" class="ad-pill">Chờ đổi mật khẩu</span>
              </div>
            </td>
            <td class="num">{{ u.owned_projects ?? 0 }}</td>
            <td>{{ fmtDate(u.created_at) }}</td>
            <td class="actions">
              <button v-if="u.system_role !== 'ADMIN'" class="ad-icon-btn" type="button" title="Cấp quyền quản trị" :disabled="busy[u.id]" @click="setRole(u, 'ADMIN')"><span class="material-symbols-outlined">shield_person</span></button>
              <button v-else class="ad-icon-btn" type="button" title="Bỏ quyền quản trị" :disabled="busy[u.id] || u.id === myId" @click="setRole(u, 'PARTICIPANT')"><span class="material-symbols-outlined">remove_moderator</span></button>
              <button v-if="u.status === 'ACTIVE'" class="ad-icon-btn" type="button" title="Khoá tài khoản" :disabled="busy[u.id] || u.id === myId" @click="setActive(u, false)"><span class="material-symbols-outlined">lock</span></button>
              <button v-else class="ad-icon-btn" type="button" title="Mở khoá" :disabled="busy[u.id]" @click="setActive(u, true)"><span class="material-symbols-outlined">lock_open</span></button>
              <button class="ad-icon-btn" type="button" title="Đặt lại mật khẩu" :disabled="busy[u.id] || u.provider === 'GOOGLE'" @click="resetPassword(u)"><span class="material-symbols-outlined">password</span></button>
              <button class="ad-icon-btn danger" type="button" title="Xoá tài khoản" :disabled="busy[u.id] || u.id === myId" @click="remove(u)"><span class="material-symbols-outlined">delete</span></button>
            </td>
          </tr>
          <tr v-if="openId === u.id">
            <td></td>
            <td colspan="6">
              <p class="wk-small wk-muted" style="margin: 0 0 6px">Đăng nhập bằng {{ u.provider === 'GOOGLE' ? 'Google' : 'email và mật khẩu' }} · Hoạt động gần đây</p>
              <p v-if="!activity[u.id]" class="wk-muted wk-small">Đang tải…</p>
              <p v-else-if="!activity[u.id].length" class="wk-muted wk-small">Chưa có hoạt động.</p>
              <ul v-else class="ad-feed">
                <li v-for="l in activity[u.id]" :key="l._id">
                  <time :title="fmtDateTime(l.created_at)">{{ fromNow(l.created_at) }}</time>
                  <span>{{ ACTION_LABELS[l.action] ?? l.action }}<template v-if="l.details?.message"> — <span class="wk-muted">{{ l.details.message }}</span></template></span>
                  <span></span>
                </li>
              </ul>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>
