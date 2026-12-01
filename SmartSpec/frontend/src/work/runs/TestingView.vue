<script setup>
import { computed, onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import { formatDateTime } from '../labels'
import { CASE_STATUS } from './labels'

/**
 * Tab "Kiểm thử" (Cổng 4): độ phủ test theo use case của phiên bản đặc tả hiện hành (`/api/ci/projects/:id/coverage`),
 * các lần CI báo kết quả (`/reports`, chi tiết `/api/ci/reports/:id`) và mã test case để đặt vào tên test tự động
 * (`/testcase-codes`). Kết quả khớp theo mã `TC-…` trong tên test của báo cáo JUnit.
 */
const { ssId } = useWork()
const cov = ref(null)
const reports = ref(null)
const codes = ref(null)
const error = ref(null)
const get = async (path) => (await axiosClient.get(path)).data?.data
onMounted(async () => {
  try {
    ;[cov.value, reports.value, codes.value] = await Promise.all([
      get(`/api/ci/projects/${ssId.value}/coverage`),
      get(`/api/ci/projects/${ssId.value}/reports`),
      get(`/api/ci/projects/${ssId.value}/testcase-codes`),
    ])
  } catch (e) {
    error.value = e?.response?.data?.message ?? 'Không tải được dữ liệu kiểm thử'
  }
})

const pct = (r) => Math.round((r ?? 0) * 100)
const rowCoverage = (u) => (u.testcases ? u.passing / u.testcases : 0)
const openUc = ref(null)

const report = ref(null)
const reportFilter = ref('bad')
async function openReport(r) {
  if (report.value?._id === r.id) return (report.value = null)
  report.value = { _id: r.id, loading: true }
  try {
    report.value = await get(`/api/ci/reports/${r.id}`)
  } catch {
    report.value = null
  }
}
const reportCases = computed(() => {
  const cases = report.value?.cases ?? []
  return reportFilter.value === 'bad' ? cases.filter((c) => c.status === 'failed' || c.status === 'error') : cases
})
const sourceLabel = (s) => (s === 'github_actions' ? 'GitHub Actions' : 'Gửi lên')
const showHow = ref(false)
const origin = window.location.origin.replace(':5174', ':8000')
</script>

<template>
  <div class="wk-stack">
    <p v-if="error" class="wk-card wk-error-line">{{ error }}</p>

    <section class="wk-card wk-stack">
      <h2>Độ phủ test theo use case</h2>
      <p v-if="cov === null && !error" class="wk-muted">Đang tải…</p>
      <template v-else-if="cov">
        <div class="wk-stats">
          <div class="wk-stat"><strong>{{ cov.totals.covered }}/{{ cov.totals.usecases }}</strong><span class="wk-muted wk-small">Use case có test đạt</span></div>
          <div class="wk-stat"><strong>{{ cov.totals.testcases }}</strong><span class="wk-muted wk-small">Test case</span></div>
          <div class="wk-stat"><strong>{{ cov.totals.automated }}</strong><span class="wk-muted wk-small">Đã tự động hoá</span></div>
          <div class="wk-stat"><strong>{{ cov.totals.passing }}</strong><span class="wk-muted wk-small">Đạt lần gần nhất</span></div>
          <div class="wk-stat" :class="{ 'wk-stat-warn': cov.totals.failing > 0 }"><strong>{{ cov.totals.failing }}</strong><span class="wk-muted wk-small">Hỏng lần gần nhất</span></div>
        </div>
        <p v-if="!cov.usecases.length" class="wk-muted">Chưa có phiên bản đặc tả hoàn tất.</p>
        <table v-else class="ts-table">
          <thead><tr><th>Use case</th><th class="num">Test case</th><th class="num">Tự động</th><th class="num">Đạt</th><th class="num">Hỏng</th><th>Độ phủ</th></tr></thead>
          <tbody>
            <template v-for="u in cov.usecases" :key="u.usecaseId">
              <tr class="ts-click" @click="openUc = openUc === u.usecaseId ? null : u.usecaseId">
                <td>{{ u.name }}</td>
                <td class="num">{{ u.testcases }}</td>
                <td class="num">{{ u.automated }}</td>
                <td class="num">{{ u.passing }}</td>
                <td class="num" :class="{ bad: u.failing }">{{ u.failing }}</td>
                <td><span class="ts-bar"><span :style="{ width: `${pct(rowCoverage(u))}%` }"></span></span> {{ pct(rowCoverage(u)) }}%</td>
              </tr>
              <tr v-if="openUc === u.usecaseId">
                <td colspan="6">
                  <p v-if="!u.cases.length" class="wk-small wk-muted">Use case chưa có test case. Tạo ở mục Test case của Đặc tả.</p>
                  <ul v-else class="ts-cases">
                    <li v-for="c in u.cases" :key="c.code" class="wk-small">
                      <code>{{ c.code }}</code> {{ c.title }}
                      <span class="wk-chip">{{ c.automated ? 'Tự động' : 'Thủ công' }}</span>
                      <span v-if="c.lastRun" class="wk-chip" :class="{ 'wk-blocked': c.lastRun !== 'passed' && c.lastRun !== 'skipped' }">{{ CASE_STATUS[c.lastRun] ?? c.lastRun }}</span>
                    </li>
                  </ul>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
        <p class="wk-small wk-muted">Độ phủ = số test case đạt ở lần CI gần nhất / số test case của use case.</p>
      </template>
    </section>

    <section class="wk-card wk-stack">
      <h2>Kết quả CI</h2>
      <p v-if="reports === null && !error" class="wk-muted">Đang tải…</p>
      <p v-else-if="!reports?.length" class="wk-muted wk-small">Chưa có lần CI nào báo kết quả. Xem cách nối CI ở dưới.</p>
      <table v-else class="ts-table">
        <thead><tr><th>Lúc</th><th>Nguồn</th><th>Nhánh</th><th class="num">Đạt</th><th class="num">Hỏng</th><th class="num">Khớp đặc tả</th><th></th></tr></thead>
        <tbody>
          <template v-for="r in reports" :key="r.id">
            <tr>
              <td class="wk-small">{{ formatDateTime(r.createdAt) }}</td>
              <td class="wk-small">{{ sourceLabel(r.source) }}<template v-if="r.runId"> · lượt chạy AI</template></td>
              <td class="wk-small"><a v-if="r.url" :href="r.url" target="_blank" rel="noopener">{{ r.branch ?? '—' }}</a><template v-else>{{ r.branch ?? '—' }}</template><span v-if="r.sha" class="wk-muted"> {{ r.sha.slice(0, 7) }}</span></td>
              <td class="num">{{ r.totals?.passed ?? 0 }}</td>
              <td class="num" :class="{ bad: r.totals?.failed }">{{ r.totals?.failed ?? 0 }}</td>
              <td class="num">{{ r.matched }}<span v-if="r.unknownCodes?.length" class="wk-muted" :title="r.unknownCodes.join(', ')"> (+{{ r.unknownCodes.length }} mã lạ)</span></td>
              <td><button type="button" class="wk-link" @click="openReport(r)">{{ report?._id === r.id ? 'Đóng' : 'Chi tiết' }}</button></td>
            </tr>
            <tr v-if="report?._id === r.id">
              <td colspan="7">
                <p v-if="report.loading" class="wk-small wk-muted">Đang tải…</p>
                <template v-else>
                  <div class="wk-row wk-small">
                    <label><input v-model="reportFilter" type="radio" value="bad" /> Chỉ test hỏng</label>
                    <label><input v-model="reportFilter" type="radio" value="all" /> Tất cả ({{ report.cases?.length ?? 0 }})</label>
                  </div>
                  <p v-if="!reportCases.length" class="wk-small wk-muted">Không có test hỏng.</p>
                  <ul class="ts-cases">
                    <li v-for="(c, i) in reportCases.slice(0, 200)" :key="i" class="wk-small">
                      <span class="wk-chip" :class="{ 'wk-blocked': c.status === 'failed' || c.status === 'error' }">{{ CASE_STATUS[c.status] ?? c.status }}</span>
                      {{ c.classname ? `${c.classname} › ` : '' }}{{ c.name }}
                      <code v-for="code in c.codes" :key="code">{{ code }}</code>
                      <pre v-if="c.message" class="ts-msg">{{ c.message }}</pre>
                    </li>
                  </ul>
                </template>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </section>

    <section class="wk-card wk-stack">
      <div class="wk-between">
        <h2>Nối test tự động với đặc tả</h2>
        <button type="button" class="wk-link" @click="showHow = !showHow">{{ showHow ? 'Thu gọn' : 'Xem hướng dẫn' }}</button>
      </div>
      <template v-if="showHow">
        <ol class="wk-small ts-how">
          <li>Đặt mã test case vào tên test tự động, ví dụ <code>it('TC-AB12CD đăng nhập sai mật khẩu', …)</code>.</li>
          <li>
            Kho đã liên kết GitHub: kết quả JUnit (artifact của GitHub Actions) được đọc tự động khi workflow chạy xong. CI khác: gửi
            file JUnit XML bằng token cá nhân (tạo ở <router-link to="/connect-claude">Kết nối Claude</router-link>):
            <pre class="ts-msg">curl -X POST {{ origin }}/api/ci/projects/{{ ssId }}/reports \
  -H "Authorization: Bearer ssp_…" -H "Content-Type: application/json" \
  -d '{"branch":"main","files":[{"name":"junit.xml","content":"&lt;testsuite…"}]}'</pre>
          </li>
        </ol>
        <p class="wk-small"><strong>{{ codes?.length ?? 0 }}</strong> mã test case của dự án:</p>
        <ul class="ts-cases ts-codes">
          <li v-for="c in codes ?? []" :key="c.code" class="wk-small"><code>{{ c.code }}</code> {{ c.title }}</li>
        </ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.ts-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.ts-table th { text-align: left; font-weight: 500; font-size: 12px; color: var(--muted); padding: 6px; border-bottom: 1px solid var(--border); white-space: nowrap; }
.ts-table td { padding: 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
.ts-click { cursor: pointer; }
.ts-click:hover { background: var(--sunken); }
.num { text-align: right; font-variant-numeric: tabular-nums; }
.bad { color: var(--danger); }
.ts-bar { display: inline-block; width: 80px; height: 6px; margin-right: 6px; vertical-align: middle; background: var(--sunken); border-radius: 3px; overflow: hidden; }
.ts-bar span { display: block; height: 100%; background: var(--ink); }
.ts-cases { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.ts-codes { max-height: 240px; overflow: auto; }
.ts-cases code, .ts-how code { font-size: 12px; background: var(--sunken); padding: 0 4px; border-radius: 4px; }
.ts-msg { margin: 4px 0 0; padding: 6px 8px; background: var(--sunken); border-radius: 8px; font-size: 12px; white-space: pre-wrap; max-height: 160px; overflow: auto; }
.ts-how { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; }
</style>
