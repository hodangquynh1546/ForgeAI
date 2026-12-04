<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import AdminPlatformPanel from '@/components/admin/AdminPlatformPanel.vue'
import { RUN_STATUS } from '@/work/runs/labels'
import AdChart from './charts/AdChart.vue'
import AdBarList from './charts/AdBarList.vue'
import { prefs } from '@/utils/preferences'
import { FEATURE_LABELS, actionLabel, apiError, fmtDateTime, fmtNumber, fmtUsd, fromNow, logMessage } from './shared'

/**
 * Tổng quan: số liệu chính; doanh thu (giá thuê bao theo tài khoản), chi phí AI thật, lợi nhuận theo tháng; tăng trưởng
 * người dùng/dự án/đặc tả; AI theo ngày, theo tính năng, lượt AI chạy task; tình trạng hệ thống; hoạt động gần đây.
 */
const toast = useToast()
const stats = ref(null)
const trends = ref(null)
const logs = ref(null)
const charts = ref(null)
const failure = ref(null)
const months = ref(12)

async function loadCharts() {
  try {
    const { data } = await axiosClient.get('/api/admin/dashboard/charts', { params: { months: months.value } })
    charts.value = data.data
    if (!billingEdit.value) billingForm.value = { ...data.data.billing }
  } catch (e) {
    toast.error(apiError(e, 'Không tải được biểu đồ'))
  }
}
onMounted(async () => {
  const [s, t, l] = await Promise.allSettled([
    axiosClient.get('/api/admin/dashboard/stats'),
    axiosClient.get('/api/stats/trends'),
    axiosClient.get('/api/logs', { params: { limit: 8 } }),
    loadCharts(),
  ])
  if (s.status === 'fulfilled') stats.value = s.value.data.data
  else failure.value = apiError(s.reason, 'Không tải được số liệu')
  if (t.status === 'fulfilled') trends.value = t.value.data
  logs.value = l.status === 'fulfilled' ? l.value.data?.data?.items ?? [] : []
})
watch(months, loadCharts)

const who = (log) => log.user_id?.name || log.user_id?.email || 'Hệ thống'

// ---------------------------------------------------------------- định dạng
const currency = computed(() => charts.value?.billing.currency ?? 'VND')
const money = (v) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: currency.value, maximumFractionDigits: currency.value === 'USD' ? 2 : 0 }).format(v ?? 0)
const moneyAxis = (v) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(v)
// Nhãn tháng theo ngôn ngữ đang chọn (nhãn trục là SVG nên bộ dịch giao diện không đụng tới)
const LOCALE = { en: 'en-US', ja: 'ja-JP' }
const monthDate = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1, 1))
const fmtMonth = (m, opts) => new Intl.DateTimeFormat(LOCALE[prefs.language], { timeZone: 'UTC', ...opts }).format(monthDate(m))
const short = (m) => (LOCALE[prefs.language] ? fmtMonth(m, { month: 'short', year: '2-digit' }) : `T${Number(m.slice(5))}/${m.slice(2, 4)}`)
const long = (m) => (LOCALE[prefs.language] ? fmtMonth(m, { month: 'long', year: 'numeric' }) : `Tháng ${Number(m.slice(5))}/${m.slice(0, 4)}`)
const dayShort = (d) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`

// ---------------------------------------------------------------- số liệu tài chính tháng này so với tháng trước
const fin = computed(() => {
  const rows = charts.value?.monthly ?? []
  const cur = rows.at(-1), prev = rows.at(-2)
  if (!cur) return null
  const delta = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 100) : null)
  return { cur, prev, revenue: delta(cur.revenue, prev?.revenue), cost: delta(cur.aiCost, prev?.aiCost), profit: delta(cur.profit, prev?.profit) }
})
const deltaText = (d) => (d === null || d === undefined ? '' : `${d > 0 ? '+' : ''}${d}% so với tháng trước`)

// ---------------------------------------------------------------- chuỗi cho biểu đồ
const monthly = computed(() => charts.value?.monthly ?? [])
const mCats = computed(() => monthly.value.map((r) => short(r.month)))
const mTitles = computed(() => monthly.value.map((r) => long(r.month)))
const financeSeries = computed(() => [
  { id: 'revenue', name: 'Doanh thu', kind: 'bar', color: 'viz-1', values: monthly.value.map((r) => r.revenue) },
  { id: 'cost', name: 'Chi phí AI', kind: 'bar', color: 'viz-2', values: monthly.value.map((r) => r.aiCost) },
  { id: 'profit', name: 'Lợi nhuận', kind: 'line', color: 'viz-3', values: monthly.value.map((r) => r.profit) },
])
const userSeries = computed(() => [
  { id: 'total', name: 'Tổng người dùng', kind: 'line', color: 'viz-1', values: monthly.value.map((r) => r.totalUsers) },
])
const createdSeries = computed(() => [
  { id: 'projects', name: 'Dự án mới', kind: 'bar', color: 'viz-1', values: monthly.value.map((r) => r.newProjects) },
  { id: 'usecases', name: 'Use case mới', kind: 'bar', color: 'viz-2', values: monthly.value.map((r) => r.newUsecases) },
  { id: 'testcases', name: 'Test case mới', kind: 'bar', color: 'viz-3', values: monthly.value.map((r) => r.newTestcases) },
])
const daily = computed(() => charts.value?.daily ?? [])
const aiDailySeries = computed(() => [
  { id: 'ok', name: 'Thành công', kind: 'bar', color: 'viz-1', values: daily.value.map((d) => d.ok) },
  { id: 'failed', name: 'Lỗi hoặc bị chặn', kind: 'bar', color: 'viz-bad', values: daily.value.map((d) => d.failed) },
])
const featureItems = computed(() =>
  (charts.value?.aiByFeature ?? []).map((f) => ({ key: f.feature, label: FEATURE_LABELS[f.feature] ?? (f.feature === 'other' ? 'Khác' : f.feature), value: f.calls, sub: fmtUsd(f.costUsd) })))
const runItems = computed(() =>
  (charts.value?.runsByStatus ?? []).sort((a, b) => b.count - a.count).map((r) => ({ key: r.status, label: RUN_STATUS[r.status]?.label ?? r.status, value: r.count })))
const totalFailed = computed(() => daily.value.reduce((s, d) => s + d.failed, 0))

// ---------------------------------------------------------------- cài đặt doanh thu
const billingEdit = ref(false)
const billingForm = ref({ currency: 'VND', defaultPrice: 0, usdRate: 25000 })
const savingBilling = ref(false)
async function saveBilling() {
  savingBilling.value = true
  try {
    await axiosClient.put('/api/admin/billing', billingForm.value)
    toast.success('Đã lưu cài đặt doanh thu')
    billingEdit.value = false
    await loadCharts()
  } catch (e) {
    toast.error(apiError(e, 'Không lưu được'))
  } finally {
    savingBilling.value = false
  }
}
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Tổng quan</h1>
      <p>Tình hình hệ thống ForgeAI: người dùng, doanh thu, chi phí AI và hoạt động.</p>
    </div>
    <div class="ad-seg" role="group" aria-label="Khoảng thời gian">
      <button v-for="m in [6, 12, 24]" :key="m" type="button" :class="{ on: months === m }" :aria-pressed="months === m" @click="months = m">{{ m }} tháng</button>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <section class="ad-kpis" aria-label="Số liệu chính">
    <router-link to="/admin/users" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">group</span>Người dùng</span>
      <strong>{{ stats ? fmtNumber(stats.users.total) : '…' }}</strong>
      <small v-if="stats">{{ stats.users.active }} hoạt động · {{ stats.users.inactive }} bị khoá</small>
      <small v-if="stats?.users.newLast7Days" class="ad-up">+{{ stats.users.newLast7Days }} trong 7 ngày</small>
    </router-link>
    <router-link to="/admin/projects" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">folder</span>Dự án</span>
      <strong>{{ stats ? fmtNumber(stats.projects.active) : '…' }}</strong>
      <small v-if="stats">{{ stats.projects.trashed }} trong thùng rác</small>
      <small v-if="trends?.projectTrend" :class="{ 'ad-up': trends.projectTrend.type === 'positive' }">{{ trends.projectTrend.value }} (7 ngày)</small>
    </router-link>
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">description</span>Đặc tả</span>
      <strong>{{ stats ? fmtNumber(stats.usecases) : '…' }}</strong>
      <small v-if="stats">use case · {{ fmtNumber(stats.testcases) }} test case</small>
    </div>
    <router-link to="/admin/ai" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">key</span>API key Claude</span>
      <strong>{{ stats ? `${stats.apiKeys.active}/${stats.apiKeys.total}` : '…' }}</strong>
      <small v-if="stats && !stats.apiKeys.active" class="wk-error-line">Chưa có key hoạt động: AI trên máy chủ sẽ lỗi</small>
      <small v-else-if="stats">đang bật</small>
    </router-link>
  </section>

  <section class="ad-kpis" aria-label="Tài chính tháng này">
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">payments</span>Doanh thu tháng này</span>
      <strong>{{ fin ? money(fin.cur.revenue) : '…' }}</strong>
      <small v-if="fin">{{ fin.cur.payingUsers }} tài khoản trả phí</small>
      <small v-if="fin?.revenue !== null && fin" :class="fin.revenue >= 0 ? 'ad-up' : 'ad-down'">{{ deltaText(fin.revenue) }}</small>
    </div>
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">smart_toy</span>Chi phí AI tháng này</span>
      <strong>{{ fin ? money(fin.cur.aiCost) : '…' }}</strong>
      <small v-if="fin">{{ fmtUsd(fin.cur.aiCostUsd) }} · {{ fmtNumber(fin.cur.aiCalls) }} lệnh gọi</small>
      <small v-if="fin?.cost !== null && fin" :class="fin.cost <= 0 ? 'ad-up' : 'ad-down'">{{ deltaText(fin.cost) }}</small>
    </div>
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">trending_up</span>Lợi nhuận tháng này</span>
      <strong :class="{ 'ad-down': fin && fin.cur.profit < 0 }">{{ fin ? money(fin.cur.profit) : '…' }}</strong>
      <small>doanh thu − chi phí AI</small>
      <small v-if="fin?.profit !== null && fin" :class="fin.profit >= 0 ? 'ad-up' : 'ad-down'">{{ deltaText(fin.profit) }}</small>
    </div>
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">sell</span>Giá thuê bao mặc định</span>
      <strong>{{ charts ? money(charts.billing.defaultPrice) : '…' }}</strong>
      <small>mỗi tài khoản / tháng</small>
      <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" style="justify-self: start" @click="billingEdit = !billingEdit">Cài đặt doanh thu</button>
    </div>
  </section>

  <form v-if="billingEdit" class="ad-panel" @submit.prevent="saveBilling">
    <h2>Cài đặt doanh thu</h2>
    <p class="wk-small wk-muted" style="margin: 0">
      Doanh thu tháng = tổng giá thuê bao của các tài khoản đang hoạt động (giá riêng ở chi tiết người dùng, không có thì lấy giá mặc định). Lợi nhuận = doanh thu − chi phí AI thật đổi theo tỷ giá. Tháng đã qua được chốt ở lần xem đầu sau khi kết thúc; chỉ tính từ tháng lưu cài đặt lần đầu<template v-if="charts?.billing.startedMonth"> ({{ long(charts.billing.startedMonth) }})</template>.
    </p>
    <div class="ad-billing">
      <label>Đơn vị tiền
        <select v-model="billingForm.currency"><option value="VND">VND</option><option value="USD">USD</option><option value="JPY">JPY</option></select>
      </label>
      <label>Giá mặc định / tài khoản / tháng<input v-model.number="billingForm.defaultPrice" type="number" min="0" step="any" required /></label>
      <label v-if="billingForm.currency !== 'USD'">Tỷ giá (1 USD = ? {{ billingForm.currency }})<input v-model.number="billingForm.usdRate" type="number" min="0.0001" step="any" required /></label>
      <button class="wk-btn" type="submit" :disabled="savingBilling">{{ savingBilling ? 'Đang lưu…' : 'Lưu' }}</button>
      <button class="wk-btn wk-btn-secondary" type="button" @click="billingEdit = false">Huỷ</button>
    </div>
  </form>

  <p v-if="charts && !charts.billing.startedMonth" class="wk-card wk-small" style="margin: 0">
    Chưa đặt giá thuê bao nên doanh thu và lợi nhuận đang là 0. Bấm "Cài đặt doanh thu" để bắt đầu tính.
  </p>

  <template v-if="charts">
    <AdChart
      title="Doanh thu, chi phí AI và lợi nhuận"
      :note="`Theo tháng, đơn vị ${currency}. Chi phí AI là chi phí thật của các lệnh gọi Claude trên máy chủ.`"
      :categories="mCats" :titles="mTitles" :series="financeSeries" :format="money" :axis-format="moneyAxis" :height="300"
    />
    <div class="ad-chart-grid-2">
      <AdChart title="Tổng người dùng" note="Số tài khoản (không tính quản trị viên) cuối mỗi tháng" :categories="mCats" :titles="mTitles" :series="userSeries" />
      <AdChart title="Tạo mới theo tháng" note="Dự án, use case và test case được tạo" :categories="mCats" :titles="mTitles" :series="createdSeries" />
    </div>
    <div class="ad-chart-grid-2">
      <AdChart
        title="Lệnh gọi AI 30 ngày"
        :note="totalFailed ? `${fmtNumber(totalFailed)} lệnh lỗi hoặc bị chặn (hết credit, chạm giới hạn…)` : 'Không có lệnh lỗi'"
        :categories="daily.map((d) => dayShort(d.day))" :titles="daily.map((d) => d.day.split('-').reverse().join('/'))" :series="aiDailySeries" stacked
      />
      <AdBarList title="AI theo tính năng" note="Tháng này: số lệnh gọi · chi phí" :items="featureItems" empty="Tháng này chưa có lệnh gọi AI nào." />
    </div>
    <AdBarList title="Lượt AI làm task theo trạng thái" note="Toàn bộ lượt giao task cho AI" :items="runItems" color="viz-3" empty="Chưa có lượt giao task cho AI nào." />
  </template>
  <p v-else class="wk-muted">Đang tải biểu đồ…</p>

  <AdminPlatformPanel />

  <section class="ad-panel">
    <div class="wk-between">
      <h2>Hoạt động gần đây</h2>
      <router-link to="/admin/logs" class="wk-small">Xem toàn bộ nhật ký</router-link>
    </div>
    <p v-if="logs === null" class="wk-muted">Đang tải…</p>
    <p v-else-if="!logs.length" class="wk-muted wk-small">Chưa có hoạt động nào.</p>
    <ul v-else class="ad-feed">
      <li v-for="log in logs" :key="log._id">
        <time :title="fmtDateTime(log.created_at)">{{ fromNow(log.created_at) }}</time>
        <span><strong>{{ who(log) }}</strong> · {{ actionLabel(log.action) }}<template v-if="log.details?.message"> — <span class="wk-muted">{{ logMessage(log) }}</span></template></span>
        <span v-if="log.level !== 'info'" class="ad-pill" :class="log.level === 'error' ? 'bad' : 'warn'">{{ log.level === 'error' ? 'Lỗi' : 'Cảnh báo' }}</span>
      </li>
    </ul>
  </section>
</template>
