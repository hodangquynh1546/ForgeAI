<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { getUserInfo } from '@/utils/authGuard'
import { RUN_STATUS } from '@/work/runs/labels'
import AiPolicyEditor from './AiPolicyEditor.vue'
import {
  actionLabel, FEATURE_LABELS, METRIC_LABELS, PERIOD_LABELS, apiError, emptyPolicy, fmtCompact, fmtDate, fmtDateTime,
  fmtNumber, fmtUsd, fromNow, hasRestriction, initials, logMessage } from './shared'

/**
 * Chi tiết một tài khoản: mức dùng AI theo ngày/tuần/tháng so với giới hạn, theo dự án và tính năng, 30 ngày gần nhất,
 * task được giao ở module Công việc, lượt chạy AI, hoạt động gần đây; chỉnh giới hạn AI riêng (bật/tắt, dự án, trần).
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()
const myId = getUserInfo()?.id
const backend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

const id = computed(() => String(route.params.id))
const period = ref('month')
const user = ref(null)
const missing = ref(false)
const overview = ref(null)
const work = ref(null)
const logs = ref(null)
const allProjects = ref([])
const policy = ref(emptyPolicy())
const savedPolicy = ref('')
const failure = ref(null)
const saving = ref(false)
const busy = ref(false)
const avatarBroken = ref(false)

async function loadUser() {
  const { data } = await axiosClient.get('/api/users')
  user.value = data.data.find((u) => u.id === id.value) ?? null
  missing.value = !user.value
}
async function loadOverview() {
  const { data } = await axiosClient.get(`/api/admin/users/${id.value}/overview`, { params: { period: period.value } })
  overview.value = data.data
}
async function loadWork() {
  work.value = null
  try {
    const { data } = await axiosClient.get(`/api/admin/users/${id.value}/work-tasks`, { params: { period: period.value } })
    work.value = data.data
  } catch (e) {
    work.value = { available: false, reason: apiError(e), projects: [] }
  }
}
async function loadLogs() {
  try {
    const { data } = await axiosClient.get('/api/logs', { params: { user_id: id.value, limit: 12 } })
    logs.value = data.data.items
  } catch {
    logs.value = []
  }
}
async function loadPolicy() {
  const [{ data: p }, { data: all }] = await Promise.all([
    axiosClient.get(`/api/admin/users/${id.value}/ai-policy`),
    axiosClient.get('/api/projects/admin/all'),
  ])
  const { updatedAt, ...rest } = p.data
  policy.value = { ...emptyPolicy(), ...rest, limits: { day: {}, week: {}, month: {}, ...rest.limits } }
  policy.value.updatedAt = updatedAt
  savedPolicy.value = JSON.stringify(policyBody(policy.value))
  allProjects.value = all.data.filter((p) => !p.isTrashed).map((p) => ({ id: p.id ?? p._id, name: p.name, members: p.members ?? [], ownerId: p.owner?.id ?? p.owner?._id }))
}

async function loadAll() {
  failure.value = null
  overview.value = null
  logs.value = null
  try {
    await loadUser()
    if (missing.value) return
    await Promise.all([loadOverview(), loadPolicy(), loadLogs(), loadAccount()])
  } catch (e) {
    failure.value = apiError(e, 'Không tải được thông tin tài khoản')
  }
  loadWork()
}
watch(id, loadAll, { immediate: true })
watch(period, async () => {
  try {
    await loadOverview()
  } catch (e) {
    toast.error(apiError(e))
  }
  loadWork()
})

const projectChoices = computed(() =>
  allProjects.value.map((p) => ({
    id: p.id, name: p.name,
    member: String(p.ownerId) === id.value || p.members.some((m) => String(m.id) === id.value),
  })),
)
const policyBody = (p) => ({ aiEnabled: p.aiEnabled, projectScope: p.projectScope, projectIds: [...p.projectIds].sort(), limits: p.limits, note: p.note })
const dirty = computed(() => JSON.stringify(policyBody(policy.value)) !== savedPolicy.value)

async function savePolicy() {
  saving.value = true
  try {
    await axiosClient.put(`/api/admin/users/${id.value}/ai-policy`, policyBody(policy.value))
    toast.success(account.value.planId ? 'Đã lưu giới hạn AI, tài khoản chuyển sang Tuỳ chỉnh' : 'Đã lưu giới hạn AI')
    await Promise.all([loadPolicy(), loadOverview(), loadAccount()])
  } catch (e) {
    toast.error(apiError(e, 'Không lưu được giới hạn'))
  } finally {
    saving.value = false
  }
}
async function resetPolicy() {
  if (!await appConfirm('Bỏ mọi giới hạn riêng của tài khoản này (vẫn chịu hạn mức của nhóm tài nguyên)?')) return
  policy.value = { ...emptyPolicy(), note: policy.value.note }
  savePolicy()
}

// hành động nhanh trên tài khoản
async function act(fn, ok) {
  busy.value = true
  try {
    await fn()
    toast.success(ok)
    await loadUser()
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value = false
  }
}
const toggleLock = async () => {
  const active = user.value.status !== 'ACTIVE'
  if (!active && !await appConfirm(`Khoá tài khoản ${user.value.email}? Mọi phiên đăng nhập bị đăng xuất ngay.`)) return
  act(() => axiosClient.patch(`/api/users/${id.value}/status`, { active }), active ? 'Đã mở khoá' : 'Đã khoá tài khoản')
}
async function remove() {
  if (!await appConfirm(`Xoá vĩnh viễn tài khoản ${user.value.email}? Không hoàn tác được.`)) return
  busy.value = true
  try {
    await axiosClient.delete(`/api/users/${id.value}`)
    toast.success('Đã xoá tài khoản')
    router.push('/admin/users')
  } catch (e) {
    toast.error(apiError(e))
    busy.value = false
  }
}

const avatar = computed(() => {
  const u = user.value?.avatar_url
  return u ? (u.startsWith('http') ? u : `${backend}${u}`) : null
})

// KPI của kỳ đang chọn, kèm thanh so với giới hạn
const current = computed(() => overview.value?.periods?.[period.value])
const kpis = computed(() => {
  const u = current.value
  if (!u) return []
  const lim = overview.value.policy.limits?.[period.value] ?? {}
  const item = (key, icon, value, text, sub) => {
    const limit = lim[key]
    const pct = limit ? Math.min(100, (value / limit) * 100) : null
    return { key, icon, label: METRIC_LABELS[key], text, sub, limit, pct, tone: pct == null ? '' : pct >= 100 ? 'bad' : pct >= 80 ? 'warn' : '' }
  }
  return [
    item('calls', 'bolt', u.calls, fmtNumber(u.calls), u.failed ? `${fmtNumber(u.failed)} lượt lỗi/bị chặn` : 'không có lượt lỗi'),
    item('tokens', 'data_usage', u.tokens, fmtCompact(u.tokens), `${fmtNumber(u.tokens)} token vào + ra`),
    item('cost_usd', 'payments', u.costUsd, fmtUsd(u.costUsd), 'tính theo giá model'),
    item('runs', 'smart_toy', u.runs, fmtNumber(u.runs), `${fmtNumber(u.tasks)} task khác nhau`),
  ]
})
const fmtLimit = (key, v) => (key === 'cost_usd' ? fmtUsd(v) : fmtNumber(v))

// biểu đồ 30 ngày (cột = lệnh gọi AI, chấm = lượt chạy AI)
const chart = computed(() => {
  const days = overview.value?.daily ?? []
  const max = Math.max(1, ...days.map((d) => d.calls), ...days.map((d) => d.runs))
  return { days, max, total: days.reduce((s, d) => s + d.calls, 0) }
})
const BAR_W = 14
const GAP = 6
const CH = 120

// thông điệp của các hành động này chỉ lặp lại nhãn (và là tiếng Anh do backend sinh)
const QUIET_ACTIONS = ['login', 'logout', 'failed_login']
const ROLE = { owner: 'Chủ dự án', editor: 'Người chỉnh sửa', viewer: 'Người xem' }

// Giới hạn số dự án + giá thuê bao của tài khoản. Người dùng tự tạo dự án hoặc nhận lời mời trong giới hạn này.
const account = ref({ maxProjects: '', monthlyPrice: '', projectsUsed: 0, busy: false })
const currency = ref('VND')
const plans = ref([])
const planChoice = ref('') // gói đang chọn trong ô (chưa áp dụng); '' = Tuỳ chỉnh
async function loadAccount() {
  const [{ data: a }, { data: b }, { data: pl }] = await Promise.all([
    axiosClient.get('/api/admin/accounts'),
    axiosClient.get('/api/admin/billing'),
    axiosClient.get('/api/admin/plans'),
  ])
  const mine = a.data.find((x) => x.id === id.value) ?? {}
  account.value = { maxProjects: mine.maxProjects ?? '', monthlyPrice: mine.monthlyPrice ?? '', projectsUsed: mine.projectsUsed ?? 0, busy: false, defaultPrice: b.data.defaultPrice, planId: mine.planId ?? null }
  currency.value = b.data.currency
  plans.value = pl.data.plans
  planChoice.value = mine.planId ?? ''
}
const currentPlan = computed(() => plans.value.find((p) => p.id === account.value.planId) ?? null)
const planMoney = (v) => `${fmtNumber(v)} ${currency.value}`
async function applyPlan() {
  const target = plans.value.find((p) => p.id === planChoice.value)
  const msg = target
    ? `Gán gói ${target.name} cho tài khoản này? Giá, số dự án tối đa và giới hạn AI được thay bằng giá trị của gói (phạm vi dự án dùng AI giữ nguyên).`
    : 'Chuyển tài khoản sang Tuỳ chỉnh? Giá trị hiện tại giữ nguyên, sau này sửa gói sẽ không áp vào tài khoản này nữa.'
  if (!(await appConfirm(msg, { confirmLabel: target ? 'Gán gói' : 'Chuyển' }))) return
  account.value.busy = true
  try {
    await axiosClient.put(`/api/admin/users/${id.value}/plan`, { planId: planChoice.value || null })
    toast.success(target ? `Đã gán gói ${target.name}` : 'Đã chuyển sang Tuỳ chỉnh')
    await Promise.all([loadAccount(), loadPolicy(), loadOverview()])
  } catch (e) {
    toast.error(apiError(e, 'Không gán được gói'))
    account.value.busy = false
  }
}
async function saveAccount() {
  account.value.busy = true
  try {
    const num = (v) => (v === '' || v === null ? null : Number(v))
    await axiosClient.put(`/api/admin/users/${id.value}/account`, { maxProjects: num(account.value.maxProjects), monthlyPrice: num(account.value.monthlyPrice) })
    toast.success('Đã lưu giới hạn dự án và giá thuê bao')
    await loadAccount()
  } catch (e) {
    toast.error(apiError(e, 'Không lưu được'))
    account.value.busy = false
  }
}
async function unassign(p) {
  if (!(await appConfirm(`Gỡ tài khoản này khỏi dự án "${p.name}"?`, { confirmLabel: 'Gỡ', danger: true }))) return
  try {
    await axiosClient.delete(`/api/admin/projects/${p.id}/members/${id.value}`)
    toast.success('Đã gỡ khỏi dự án')
    await Promise.all([loadOverview(), loadPolicy(), loadAccount()])
  } catch (e) {
    toast.error(apiError(e, 'Không gỡ được'))
  }
}
const runLabel = (s) => RUN_STATUS[s]?.label ?? s
const runTone = (s) => (['MERGED', 'PR_OPEN'].includes(s) ? 'ok' : s === 'ERROR' ? 'bad' : s === 'NEEDS_INFO' ? 'warn' : '')
const workTotals = computed(() => {
  const rows = work.value?.projects ?? []
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0)
  return { open: sum('open'), inProgress: sum('inProgress'), doneInPeriod: sum('doneInPeriod'), overdue: sum('overdue'), blocked: sum('blocked') }
})
</script>

<template>
  <nav class="ad-sub"><router-link to="/admin/users">Người dùng</router-link> / {{ user?.email ?? '…' }}</nav>

  <p v-if="missing" class="wk-card wk-alert">Không tìm thấy tài khoản này (có thể đã bị xoá).</p>
  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <template v-if="user">
    <header class="ad-page-head">
      <div class="ad-person">
        <span class="ad-avatar" style="width: 48px; height: 48px; font-size: 18px">
          <img v-if="avatar && !avatarBroken" :src="avatar" alt="" @error="avatarBroken = true" />
          <template v-else>{{ initials(user.name, user.email) }}</template>
        </span>
        <div>
          <h1 style="font-size: 24px">{{ user.name || user.email }}<template v-if="user.id === myId"> (bạn)</template></h1>
          <div class="wk-row" style="gap: 6px; margin-top: 4px">
            <span class="ad-sub">{{ user.email }}</span>
            <span class="ad-pill" :class="user.status === 'ACTIVE' ? 'ok' : 'bad'">{{ user.status === 'ACTIVE' ? 'Hoạt động' : 'Bị khoá' }}</span>
            <span v-if="overview && !overview.policy.aiEnabled" class="ad-pill bad">AI bị tắt</span>
            <span v-else-if="overview && hasRestriction(overview.policy)" class="ad-pill warn">Có giới hạn AI</span>
            <span class="ad-sub">Tạo {{ fmtDate(user.created_at) }} · {{ user.provider === 'GOOGLE' ? 'Google' : 'Email + mật khẩu' }}</span>
          </div>
        </div>
      </div>
      <div class="wk-row">
        <div class="ad-seg" role="group" aria-label="Kỳ thống kê">
          <button v-for="(label, k) in PERIOD_LABELS" :key="k" type="button" :class="{ on: period === k }" :aria-pressed="period === k" @click="period = k">{{ label }}</button>
        </div>
        <button class="wk-btn wk-btn-secondary" type="button" :disabled="busy || user.id === myId" @click="toggleLock">{{ user.status === 'ACTIVE' ? 'Khoá' : 'Mở khoá' }}</button>
        <button class="wk-btn wk-btn-secondary" type="button" :disabled="busy || user.id === myId" style="color: var(--danger)" @click="remove">Xoá</button>
      </div>
    </header>

    <p v-if="!overview && !failure" class="wk-muted">Đang tải…</p>

    <template v-if="overview">
      <section class="ad-kpis" :aria-label="`Mức dùng AI ${PERIOD_LABELS[period].toLowerCase()}`">
        <div v-for="k in kpis" :key="k.key" class="ad-kpi">
          <span class="label"><span class="material-symbols-outlined">{{ k.icon }}</span>{{ k.label }} · {{ PERIOD_LABELS[period].toLowerCase() }}</span>
          <strong>{{ k.text }}</strong>
          <small v-if="k.limit != null">Giới hạn {{ fmtLimit(k.key, k.limit) }} ({{ Math.round(k.pct) }}%)</small>
          <small v-else>{{ k.sub }}</small>
          <div v-if="k.limit != null" class="ad-meter" :class="k.tone"><span :style="{ width: `${k.pct}%` }"></span></div>
        </div>
      </section>

      <div class="ad-grid-2">
        <section class="ad-panel">
          <h2>Theo kỳ</h2>
          <div class="ad-table-wrap">
            <table class="ad-table">
              <thead>
                <tr><th>Kỳ</th><th class="num">Lệnh gọi</th><th class="num">Token</th><th class="num">Chi phí</th><th class="num">Task giao AI</th></tr>
              </thead>
              <tbody>
                <tr v-for="(label, k) in PERIOD_LABELS" :key="k" :style="k === period ? 'font-weight: 600' : ''">
                  <td>{{ label }}</td>
                  <td class="num">{{ fmtNumber(overview.periods[k].calls) }}<small v-if="overview.policy.limits[k]?.calls != null" class="ad-sub"> / {{ fmtNumber(overview.policy.limits[k].calls) }}</small></td>
                  <td class="num">{{ fmtCompact(overview.periods[k].tokens) }}<small v-if="overview.policy.limits[k]?.tokens != null" class="ad-sub"> / {{ fmtCompact(overview.policy.limits[k].tokens) }}</small></td>
                  <td class="num">{{ fmtUsd(overview.periods[k].costUsd) }}<small v-if="overview.policy.limits[k]?.cost_usd != null" class="ad-sub"> / {{ fmtUsd(overview.policy.limits[k].cost_usd) }}</small></td>
                  <td class="num">{{ fmtNumber(overview.periods[k].runs) }}<small v-if="overview.policy.limits[k]?.runs != null" class="ad-sub"> / {{ fmtNumber(overview.policy.limits[k].runs) }}</small></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="ad-sub" style="margin: 0">Giờ Việt Nam; tuần bắt đầu thứ Hai. Số sau "/" là giới hạn riêng.</p>
        </section>

        <section class="ad-panel">
          <h2>30 ngày gần nhất <span class="ad-sub">· {{ fmtNumber(chart.total) }} lệnh gọi AI</span></h2>
          <div>
            <svg :viewBox="`-4 0 ${chart.days.length * (BAR_W + GAP) + 8} ${CH + 22}`" width="100%" role="img" aria-label="Biểu đồ lệnh gọi AI theo ngày" style="display: block; max-height: 200px">
              <g v-for="(d, i) in chart.days" :key="d.date">
                <title>{{ fmtDate(d.date) }}: {{ d.calls }} lệnh gọi, {{ d.runs }} task giao AI, {{ fmtUsd(d.costUsd) }}</title>
                <rect :x="i * (BAR_W + GAP)" :y="0" :width="BAR_W" :height="CH" fill="transparent" />
                <rect :x="i * (BAR_W + GAP)" :y="CH - (d.calls / chart.max) * CH" :width="BAR_W" :height="Math.max(d.calls ? 2 : 0, (d.calls / chart.max) * CH)" rx="3" fill="var(--ink)" />
                <circle v-if="d.runs" :cx="i * (BAR_W + GAP) + BAR_W / 2" :cy="CH - (d.runs / chart.max) * CH" r="3.5" fill="var(--warning)" />
                <text v-if="(chart.days.length - 1 - i) % 5 === 0" :x="i * (BAR_W + GAP) + BAR_W / 2" :y="CH + 16" text-anchor="middle" font-size="10" fill="var(--muted)">{{ d.date.slice(8, 10) }}/{{ d.date.slice(5, 7) }}</text>
              </g>
            </svg>
          </div>
          <p class="ad-sub" style="margin: 0"><span style="color: var(--text)">■</span> lệnh gọi AI · <span style="color: var(--warning)">●</span> task giao cho AI</p>
        </section>
      </div>

      <section class="ad-panel">
        <h2>Dự án <span class="ad-sub">· mức dùng {{ PERIOD_LABELS[period].toLowerCase() }}</span></h2>
        <div class="ad-table-wrap">
          <table class="ad-table">
            <thead>
              <tr><th>Dự án</th><th>Vai trò</th><th>Được dùng AI</th><th class="num">Lệnh gọi</th><th class="num">Token</th><th class="num">Chi phí</th><th class="num">Task giao AI</th><th class="actions"></th></tr>
            </thead>
            <tbody>
              <tr v-if="!overview.projects.length"><td colspan="8" class="ad-empty">Chưa tham gia dự án nào.</td></tr>
              <tr v-for="p in overview.projects" :key="p.id || 'none'">
                <td>
                  {{ p.name }}
                  <span v-if="p.trashed" class="ad-pill" style="margin-left: 6px">Thùng rác</span>
                </td>
                <td>
                  <template v-if="p.memberStatus === 'former'"><span class="ad-sub">Đã rời</span></template>
                  <template v-else-if="p.role">{{ ROLE[p.role] ?? p.role }}<span v-if="p.memberStatus === 'pending'" class="ad-pill warn" style="margin-left: 6px">Chờ nhận lời mời</span></template>
                  <template v-else>—</template>
                </td>
                <td><span v-if="p.id" class="ad-pill" :class="!overview.policy.aiEnabled || !p.aiAllowed ? 'bad' : 'ok'">{{ !overview.policy.aiEnabled || !p.aiAllowed ? 'Không' : 'Có' }}</span></td>
                <td class="num">{{ fmtNumber(p.calls) }}</td>
                <td class="num">{{ fmtCompact(p.tokens) }}</td>
                <td class="num">{{ fmtUsd(p.costUsd) }}</td>
                <td class="num">{{ fmtNumber(p.runs) }}<small v-if="p.tasks" class="ad-sub"> ({{ p.tasks }} task)</small></td>
                <td class="actions">
                  <button v-if="p.id && p.role && p.role !== 'owner' && p.memberStatus !== 'former' && !p.trashed" class="ad-icon-btn danger" type="button" title="Gỡ khỏi dự án" @click="unassign(p)"><span class="material-symbols-outlined">person_remove</span></button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <form class="ad-add-member" @submit.prevent="applyPlan">
          <span class="material-symbols-outlined" aria-hidden="true">workspace_premium</span>
          <label>Gói tài khoản
            <select v-model="planChoice">
              <option value="">Tuỳ chỉnh (đặt riêng)</option>
              <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }} · {{ planMoney(p.monthlyPrice) }}/tháng</option>
            </select>
          </label>
          <button class="wk-btn wk-btn-small" type="submit" :disabled="account.busy || planChoice === (account.planId ?? '')">Áp dụng</button>
          <span class="wk-small wk-muted">
            {{ currentPlan ? `Đang dùng gói ${currentPlan.name}. Sửa riêng số dự án, giá hoặc giới hạn AI bên dưới sẽ chuyển sang Tuỳ chỉnh.` : 'Đang ở Tuỳ chỉnh: giá và giới hạn đặt riêng.' }}
          </span>
        </form>
        <form class="ad-add-member" @submit.prevent="saveAccount">
          <span class="material-symbols-outlined" aria-hidden="true">tune</span>
          <label>Số dự án tối đa
            <input v-model="account.maxProjects" type="number" min="0" max="1000" step="1" placeholder="Không giới hạn" style="width: 130px" />
          </label>
          <span class="wk-small" :class="account.maxProjects !== '' && account.projectsUsed >= Number(account.maxProjects) ? 'wk-error-line' : 'wk-muted'">
            Đang làm việc trên {{ account.projectsUsed }} dự án (tự tạo + được mời)
          </span>
          <label>Giá thuê bao / tháng ({{ currency }})
            <input v-model="account.monthlyPrice" type="number" min="0" step="any" :placeholder="`Mặc định ${fmtNumber(account.defaultPrice ?? 0)}`" style="width: 150px" />
          </label>
          <button class="wk-btn wk-btn-small" type="submit" :disabled="account.busy">Lưu</button>
        </form>
        <p class="wk-small wk-muted" style="margin: 4px 0 0">Người dùng tự tạo dự án hoặc nhận lời mời vào dự án của người khác; khi đủ số dự án tối đa thì không tạo/nhận thêm được.</p>
      </section>

      <div class="ad-grid-2">
        <section class="ad-panel">
          <h2>Task được giao ở Công việc</h2>
          <p v-if="!work" class="wk-muted wk-small">Đang tải…</p>
          <p v-else-if="!work.available" class="wk-muted wk-small">{{ work.reason }}</p>
          <template v-else>
            <div class="ad-kpis" style="grid-template-columns: repeat(auto-fit, minmax(110px, 1fr))">
              <div class="ad-kpi"><span class="label">Đang mở</span><strong>{{ workTotals.open }}</strong></div>
              <div class="ad-kpi"><span class="label">Đang làm</span><strong>{{ workTotals.inProgress }}</strong></div>
              <div class="ad-kpi"><span class="label">Xong {{ PERIOD_LABELS[period].toLowerCase() }}</span><strong>{{ workTotals.doneInPeriod }}</strong></div>
              <div class="ad-kpi"><span class="label">Quá hạn</span><strong :style="workTotals.overdue ? 'color: var(--danger)' : ''">{{ workTotals.overdue }}</strong></div>
              <div class="ad-kpi"><span class="label">Bị chặn</span><strong :style="workTotals.blocked ? 'color: var(--warning)' : ''">{{ workTotals.blocked }}</strong></div>
            </div>
            <p v-if="!work.projects.length" class="wk-muted wk-small">Chưa được giao task nào.</p>
            <div v-else class="ad-table-wrap">
              <table class="ad-table">
                <thead><tr><th>Dự án</th><th class="num">Mở</th><th class="num">Đang làm</th><th class="num">Xong (kỳ)</th><th class="num">Quá hạn</th><th class="num">Tổng</th></tr></thead>
                <tbody>
                  <tr v-for="p in work.projects" :key="p.projectId">
                    <td>{{ p.name }}</td>
                    <td class="num">{{ p.open }}</td>
                    <td class="num">{{ p.inProgress }}</td>
                    <td class="num">{{ p.doneInPeriod }}</td>
                    <td class="num" :style="p.overdue ? 'color: var(--danger)' : ''">{{ p.overdue }}</td>
                    <td class="num">{{ p.total }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </template>
        </section>

        <section class="ad-panel">
          <h2>Theo tính năng AI <span class="ad-sub">· {{ PERIOD_LABELS[period].toLowerCase() }}</span></h2>
          <p v-if="!overview.features.length" class="wk-muted wk-small">Chưa dùng AI trong kỳ này.</p>
          <div v-else class="ad-table-wrap">
            <table class="ad-table">
              <thead><tr><th>Tính năng</th><th class="num">Lệnh gọi</th><th class="num">Lỗi/bị chặn</th><th class="num">Token</th><th class="num">Chi phí</th></tr></thead>
              <tbody>
                <tr v-for="f in overview.features" :key="f.feature">
                  <td>{{ FEATURE_LABELS[f.feature] ?? f.feature }}</td>
                  <td class="num">{{ fmtNumber(f.calls) }}</td>
                  <td class="num">{{ fmtNumber(f.failed) }}</td>
                  <td class="num">{{ fmtCompact(f.tokens) }}</td>
                  <td class="num">{{ fmtUsd(f.costUsd) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="ad-panel">
        <div class="wk-row" style="justify-content: space-between">
          <h2>Giới hạn AI của tài khoản</h2>
          <span class="ad-sub">{{ overview.policy.updatedAt ? `Sửa lần cuối ${fromNow(overview.policy.updatedAt)}` : 'Chưa đặt giới hạn riêng' }}</span>
        </div>
        <AiPolicyEditor v-model="policy" :projects="projectChoices" :used="overview.periods" />
        <div class="wk-row">
          <button class="wk-btn" type="button" :disabled="saving || !dirty" @click="savePolicy">{{ saving ? 'Đang lưu…' : 'Lưu giới hạn' }}</button>
          <button v-if="dirty" class="wk-btn wk-btn-secondary" type="button" :disabled="saving" @click="loadPolicy">Huỷ thay đổi</button>
          <button v-if="hasRestriction(overview.policy)" class="wk-btn wk-btn-secondary" type="button" :disabled="saving" @click="resetPolicy">Bỏ mọi giới hạn</button>
        </div>
      </section>

      <div class="ad-grid-2">
        <section class="ad-panel">
          <h2>Lượt chạy AI gần đây</h2>
          <p v-if="!overview.recentRuns.length" class="wk-muted wk-small">Chưa giao task nào cho AI.</p>
          <ul v-else class="ad-feed">
            <li v-for="r in overview.recentRuns" :key="r.id">
              <time :title="fmtDateTime(r.createdAt)">{{ fromNow(r.createdAt) }}</time>
              <span>
                <span>{{ r.taskKey ? `${r.taskKey} · ` : '' }}{{ r.taskTitle || 'Task' }}</span>
                <span class="ad-sub"> — {{ r.projectName }} · {{ fmtUsd(r.costUsd) }}</span>
              </span>
              <span class="ad-pill" :class="runTone(r.status)">{{ runLabel(r.status) }}</span>
            </li>
          </ul>
        </section>
        <section class="ad-panel">
          <div class="wk-row" style="justify-content: space-between">
            <h2>Hoạt động gần đây</h2>
            <router-link class="ad-sub" :to="{ path: '/admin/logs', query: { user_id: id } }">Xem nhật ký</router-link>
          </div>
          <p v-if="!logs" class="wk-muted wk-small">Đang tải…</p>
          <p v-else-if="!logs.length" class="wk-muted wk-small">Chưa có hoạt động.</p>
          <ul v-else class="ad-feed">
            <li v-for="l in logs" :key="l._id">
              <time :title="fmtDateTime(l.created_at)">{{ fromNow(l.created_at) }}</time>
              <span>{{ actionLabel(l.action) }}<template v-if="l.details?.message && !QUIET_ACTIONS.includes(l.action)"> — <span class="wk-muted">{{ logMessage(l) }}</span></template></span>
              <span></span>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </template>
</template>
