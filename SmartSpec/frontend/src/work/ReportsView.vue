<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useResource } from './useResource'
import { useWork } from './context'
import ChartShell from './charts/ChartShell.vue'
import TimeSeriesChart from './charts/TimeSeriesChart.vue'
import ColumnChart from './charts/ColumnChart.vue'
import ScatterChart from './charts/ScatterChart.vue'
import { fmt } from './charts/chartUtils'
import ExportMenu from './ExportMenu.vue'
import WkAvatar from './WkAvatar.vue'

const route = useRoute()
const router = useRouter()
const { ssId, whId, project, tick } = useWork()

const VIEWS = [
  { id: 'sprint', label: 'Sprint', scrum: true },
  { id: 'velocity', label: 'Velocity', scrum: true },
  { id: 'flow', label: 'Thời gian xử lý', scrum: false },
  { id: 'workload', label: 'Khối lượng việc', scrum: false },
  { id: 'bugs', label: 'Xu hướng bug', scrum: false },
]
const views = computed(() => VIEWS.filter((v) => project.value.methodology === 'SCRUM' || !v.scrum))
const view = computed(() => views.value.find((v) => v.id === route.query.view)?.id ?? views.value[0].id)
const setView = (id) => router.replace({ query: { ...route.query, view: id } })
const at = (suffix) => (whId.value ? `/api/projects/${whId.value}${suffix}` : null)

const shortDay = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
const longDay = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit' })

// ---------- Sprint: burndown, burnup, cumulative flow ----------
const sprintList = useResource(computed(() => (view.value === 'sprint' ? at('/sprints?status=ACTIVE&status=COMPLETED') : null)))
const picked = ref(null)
const unit = ref('points')
const selectedSprint = computed(() => {
  const list = sprintList.data.value ?? []
  return picked.value ?? list.find((s) => s.status === 'ACTIVE')?.id ?? list[0]?.id ?? null
})
const charts = useResource(computed(() => (view.value === 'sprint' && selectedSprint.value ? `/api/sprints/${selectedSprint.value}/charts` : null)))
const sprintView = computed(() => {
  const data = charts.data.value
  if (!data?.started) return null
  const pts = unit.value === 'points'
  const days = data.days
  const ideal = (d) => (pts ? d.idealPoints : d.idealIssues)
  const scope = (d) => (pts ? d.scopePoints : d.scopeIssues)
  const done = (d) => (pts ? d.donePoints : d.doneIssues)
  const remaining = (d) => (pts ? d.remainingPoints : d.remainingIssues)
  const latest = days.filter((d) => d.actual).at(-1)
  const committed = pts ? data.committedPoints : data.committedIssues
  const behind = latest ? (remaining(latest) ?? 0) - ideal(latest) : 0
  const added = latest && committed != null ? (scope(latest) ?? 0) - committed : 0
  const cell = (v) => (v == null ? '–' : fmt(v))
  return {
    name: data.name,
    word: pts ? 'điểm' : 'việc',
    labels: days.map((d) => shortDay(d.date)),
    titles: days.map((d) => longDay(d.date)),
    latest,
    tiles: latest
      ? [
          { label: 'Cam kết lúc bắt đầu', value: committed != null ? fmt(committed) : '–' },
          { label: 'Đã hoàn thành', value: fmt(done(latest) ?? 0) },
          { label: 'Còn lại', value: fmt(remaining(latest) ?? 0) },
          { label: 'Phạm vi thay đổi', value: `${added > 0 ? '+' : ''}${fmt(added)}`, warn: added > 0 },
          {
            label: behind > 0.5 ? 'Chậm hơn kế hoạch' : behind < -0.5 ? 'Nhanh hơn kế hoạch' : 'Theo kế hoạch',
            value: Math.abs(behind) < 0.5 ? '0' : fmt(Math.abs(Math.round(behind * 10) / 10)),
            warn: behind > 0.5,
          },
        ]
      : [],
    burndown: [
      { id: 'ideal', name: 'Lý tưởng', values: days.map(ideal), tone: 'mid', dash: true },
      { id: 'remaining', name: 'Thực tế còn lại', values: days.map(remaining), tone: 'ink' },
    ],
    burndownRows: days.map((d) => [longDay(d.date), fmt(ideal(d)), cell(remaining(d))]),
    burnup: [
      { id: 'scope', name: 'Phạm vi', values: days.map(scope), tone: 'mid' },
      { id: 'done', name: 'Đã hoàn thành', values: days.map(done), tone: 'ink' },
    ],
    burnupRows: days.map((d) => [longDay(d.date), cell(scope(d)), cell(done(d))]),
    cfd: [
      { id: 'done', name: 'Hoàn thành', values: days.map((d) => d.doneIssues), tone: 'ink', area: true },
      { id: 'doing', name: 'Đang làm', values: days.map((d) => d.inProgressIssues), tone: 'mid', area: true },
      { id: 'todo', name: 'Cần làm', values: days.map((d) => d.todoIssues), tone: 'soft', area: true },
    ],
    cfdRows: days.map((d) => [longDay(d.date), d.todoIssues ?? '–', d.inProgressIssues ?? '–', d.doneIssues ?? '–']),
  }
})

// ---------- Velocity ----------
const velocity = useResource(computed(() => (view.value === 'velocity' ? at('/reports/velocity') : null)))

// ---------- Lead time / cycle time ----------
const flowDays = ref(90)
const flow = useResource(computed(() => (view.value === 'flow' ? at(`/reports/lead-time?days=${flowDays.value}`) : null)))
const epochDay = (iso) => Math.floor(Date.parse(`${iso}T00:00:00Z`) / 86_400_000)
const fromEpochDay = (day) => {
  const d = new Date(day * 86_400_000)
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
const flowView = computed(() => {
  const data = flow.data.value
  if (!data || data.summary.count === 0) return null
  const xMax = Math.max(...data.points.map((p) => epochDay(p.doneDate)))
  const points = data.points.flatMap((p) => {
    const x = epochDay(p.doneDate)
    const detail = `Lead ${fmt(p.leadDays)} ngày${p.cycleDays != null ? ` · Cycle ${fmt(p.cycleDays)} ngày` : ''}`
    const out = [{ id: `${p.issueId}-lead`, x, y: p.leadDays, tone: 'soft', title: `${p.key} ${p.title}`, detail }]
    if (p.cycleDays != null) out.push({ id: `${p.issueId}-cycle`, x, y: p.cycleDays, tone: 'ink', title: `${p.key} ${p.title}`, detail })
    return out
  })
  return { xMax, xMin: xMax - data.days, points }
})
const dayText = (v) => (v == null ? '–' : `${fmt(v)} ngày`)

// ---------- Workload ----------
const workload = useResource(computed(() => (view.value === 'workload' ? at('/reports/workload') : null)))
const workloadMax = computed(() => Math.max(...(workload.data.value?.rows ?? []).map((r) => r.todoIssues + r.inProgressIssues), 0))
const personName = (r) => r.fullName ?? 'Chưa giao'

// ---------- Bug trend ----------
const bugWeeks = ref(8)
const bugs = useResource(computed(() => (view.value === 'bugs' ? at(`/reports/bug-trend?weeks=${bugWeeks.value}`) : null)))
const bugNow = computed(() => bugs.data.value?.weeks.at(-1) ?? null)
const bugTotal = computed(() => (bugs.data.value?.weeks ?? []).reduce((sum, w) => sum + w.created, 0))

watch(tick, () => [sprintList, charts, velocity, flow, workload, bugs].forEach((r) => r.reload()))
</script>

<template>
  <div class="wk-stack">
    <nav class="wk-segmented" aria-label="Loại báo cáo" style="align-self: flex-start">
      <button v-for="v in views" :key="v.id" type="button" :class="{ on: v.id === view }" @click="setView(v.id)">{{ v.label }}</button>
    </nav>

    <!-- Sprint -->
    <template v-if="view === 'sprint'">
      <p v-if="sprintList.error.value" class="wk-error-line">{{ sprintList.error.value }}</p>
      <p v-else-if="!sprintList.data.value" class="wk-muted">Đang tải…</p>
      <section v-else-if="!selectedSprint" class="wk-card wk-stack">
        <h2>Chưa có sprint nào để báo cáo</h2>
        <p class="wk-muted wk-prewrap">Biểu đồ xuất hiện khi bạn bắt đầu sprint đầu tiên. <router-link :to="`/project/${ssId}/work/sprints`">Đi tới Sprint</router-link></p>
      </section>
      <template v-else>
        <div class="wk-filters">
          <ExportMenu :options="[{ label: 'Báo cáo sprint', path: `/api/sprints/${selectedSprint}/export` }, { label: 'Số liệu theo ngày', path: `/api/sprints/${selectedSprint}/export/daily` }]" />
          <select :value="selectedSprint" aria-label="Chọn sprint" @change="picked = $event.target.value">
            <option v-for="s in sprintList.data.value" :key="s.id" :value="s.id">{{ s.name }} ({{ s.status === 'ACTIVE' ? 'đang chạy' : 'đã xong' }})</option>
          </select>
          <span class="wk-segmented" role="group" aria-label="Đơn vị">
            <button type="button" :class="{ on: unit === 'points' }" @click="unit = 'points'">Story Points</button>
            <button type="button" :class="{ on: unit === 'issues' }" @click="unit = 'issues'">Số công việc</button>
          </span>
        </div>
        <p v-if="charts.error.value" class="wk-error-line">{{ charts.error.value }}</p>
        <p v-else-if="!charts.data.value" class="wk-muted">Đang tải…</p>
        <section v-else-if="!charts.data.value.started" class="wk-card wk-stack">
          <h2>Sprint chưa bắt đầu</h2>
          <p class="wk-muted wk-prewrap">Biểu đồ được vẽ từ dữ liệu ghi lại mỗi ngày kể từ lúc bắt đầu sprint, nên chưa có gì để hiển thị.</p>
        </section>
        <template v-else-if="sprintView">
          <div v-if="sprintView.latest" class="wk-stats">
            <div v-for="t in sprintView.tiles" :key="t.label" class="wk-stat" :class="{ 'wk-stat-warn': t.warn }">
              <strong>{{ t.value }}</strong><span class="wk-small">{{ t.label }}</span><span class="wk-muted wk-small">{{ sprintView.word }}</span>
            </div>
          </div>
          <div class="chart-grid-2">
            <ChartShell
              title="Burndown"
              note="Công việc còn lại theo ngày. Đường thực tế nằm trên đường lý tưởng là chậm hơn kế hoạch, nằm dưới là nhanh hơn."
              :legend="[{ name: 'Lý tưởng', tone: 'mid', dash: true }, { name: 'Thực tế còn lại', tone: 'ink' }]"
              :head="['Ngày', 'Lý tưởng', 'Còn lại']"
              :rows="sprintView.burndownRows"
            >
              <TimeSeriesChart :label="`Burndown ${sprintView.name}`" :labels="sprintView.labels" :titles="sprintView.titles" :series="sprintView.burndown" />
            </ChartShell>
            <ChartShell
              title="Burnup"
              note="Khoảng cách giữa hai đường là việc còn lại. Đường phạm vi đi lên nghĩa là phạm vi sprint đã tăng."
              :legend="[{ name: 'Phạm vi', tone: 'mid' }, { name: 'Đã hoàn thành', tone: 'ink' }]"
              :head="['Ngày', 'Phạm vi', 'Đã hoàn thành']"
              :rows="sprintView.burnupRows"
            >
              <TimeSeriesChart :label="`Burnup ${sprintView.name}`" :labels="sprintView.labels" :titles="sprintView.titles" :series="sprintView.burnup" />
            </ChartShell>
          </div>
          <ChartShell
            title="Cumulative flow"
            note="Số công việc ở từng trạng thái theo ngày. Dải nào phình rộng ra là nơi công việc đang dồn lại."
            :legend="[{ name: 'Hoàn thành', tone: 'ink', area: true }, { name: 'Đang làm', tone: 'mid', area: true }, { name: 'Cần làm', tone: 'soft', area: true }]"
            :head="['Ngày', 'Cần làm', 'Đang làm', 'Hoàn thành']"
            :rows="sprintView.cfdRows"
          >
            <TimeSeriesChart :label="`Cumulative flow ${sprintView.name}`" :labels="sprintView.labels" :titles="sprintView.titles" :series="sprintView.cfd" />
          </ChartShell>
        </template>
      </template>
    </template>

    <!-- Velocity -->
    <template v-else-if="view === 'velocity'">
      <p v-if="velocity.error.value" class="wk-error-line">{{ velocity.error.value }}</p>
      <p v-else-if="!velocity.data.value" class="wk-muted">Đang tải…</p>
      <section v-else-if="!velocity.data.value.sprints.length" class="wk-card wk-stack">
        <h2>Chưa có sprint nào hoàn thành</h2>
        <p class="wk-muted wk-prewrap">Velocity xuất hiện sau khi bạn hoàn thành sprint đầu tiên.</p>
      </section>
      <template v-else>
        <div class="wk-filters"><ExportMenu :options="[{ label: 'Velocity', path: `/api/projects/${whId}/export/velocity` }]" /></div>
        <div class="wk-stats">
          <div class="wk-stat"><strong>{{ velocity.data.value.average != null ? fmt(velocity.data.value.average) : '–' }}</strong><span class="wk-small">Trung bình 3 sprint gần nhất</span><span class="wk-muted wk-small">điểm mỗi sprint</span></div>
          <div class="wk-stat"><strong>{{ fmt(velocity.data.value.sprints.at(-1).completedPoints) }}</strong><span class="wk-small">Sprint gần nhất: {{ velocity.data.value.sprints.at(-1).name }}</span><span class="wk-muted wk-small">trên {{ velocity.data.value.sprints.at(-1).committedPoints }} điểm cam kết</span></div>
          <div class="wk-stat"><strong>{{ velocity.data.value.sprints.length }}</strong><span class="wk-small">Số sprint đã hoàn thành</span><span class="wk-muted wk-small">hiển thị tối đa 10 gần nhất</span></div>
        </div>
        <ChartShell
          title="Velocity"
          note="Story Points hoàn thành qua từng sprint. Chỉ dùng để dự báo năng lực của chính team này, không để so sánh với team khác."
          :legend="[{ name: 'Cam kết', tone: 'soft', area: true }, { name: 'Hoàn thành', tone: 'ink', area: true }]"
          :head="['Sprint', 'Cam kết (điểm)', 'Hoàn thành (điểm)', 'Cam kết (việc)', 'Hoàn thành (việc)']"
          :rows="velocity.data.value.sprints.map((s) => [s.name, s.committedPoints, s.completedPoints, s.committedIssues, s.completedIssues])"
        >
          <ColumnChart
            label="Velocity qua các sprint"
            :categories="velocity.data.value.sprints.map((s) => s.name)"
            :series="[
              { id: 'committed', name: 'Cam kết', values: velocity.data.value.sprints.map((s) => s.committedPoints), tone: 'soft' },
              { id: 'completed', name: 'Hoàn thành', values: velocity.data.value.sprints.map((s) => s.completedPoints), tone: 'ink' },
            ]"
            :reference="velocity.data.value.average != null ? { value: velocity.data.value.average, name: 'Trung bình' } : null"
          >
            <template #extra="{ index }">
              <div class="wk-muted wk-small">{{ velocity.data.value.sprints[index].completedIssues }}/{{ velocity.data.value.sprints[index].committedIssues }} công việc</div>
            </template>
          </ColumnChart>
        </ChartShell>
      </template>
    </template>

    <!-- Lead time / cycle time -->
    <template v-else-if="view === 'flow'">
      <div class="wk-filters">
        <ExportMenu :options="[{ label: `Lead time và cycle time (${flowDays} ngày)`, path: `/api/projects/${whId}/export/lead-time?days=${flowDays}` }]" />
        <select v-model.number="flowDays" aria-label="Khoảng thời gian">
          <option :value="30">30 ngày qua</option>
          <option :value="90">90 ngày qua</option>
          <option :value="180">180 ngày qua</option>
          <option :value="365">1 năm qua</option>
        </select>
      </div>
      <p v-if="flow.error.value" class="wk-error-line">{{ flow.error.value }}</p>
      <p v-else-if="!flow.data.value" class="wk-muted">Đang tải…</p>
      <section v-else-if="!flowView" class="wk-card wk-stack">
        <h2>Chưa có công việc nào hoàn thành trong khoảng này</h2>
        <p class="wk-muted wk-prewrap">Lead time và cycle time được tính từ lúc tạo hoặc bắt đầu làm đến lúc chuyển sang Hoàn thành.</p>
      </section>
      <template v-else>
        <div class="wk-stats">
          <div class="wk-stat"><strong>{{ flow.data.value.summary.count }}</strong><span class="wk-small">Công việc đã hoàn thành</span><span class="wk-muted wk-small">trong {{ flow.data.value.days }} ngày</span></div>
          <div class="wk-stat"><strong>{{ dayText(flow.data.value.summary.medianCycle) }}</strong><span class="wk-small">Cycle time trung vị</span><span class="wk-muted wk-small">từ lúc bắt đầu làm</span></div>
          <div class="wk-stat"><strong>{{ dayText(flow.data.value.summary.p85Cycle) }}</strong><span class="wk-small">Cycle time p85</span><span class="wk-muted wk-small">85% xong trong thời gian này</span></div>
          <div class="wk-stat"><strong>{{ dayText(flow.data.value.summary.medianLead) }}</strong><span class="wk-small">Lead time trung vị</span><span class="wk-muted wk-small">từ lúc tạo</span></div>
        </div>
        <ChartShell
          title="Lead time và Cycle time"
          note="Mỗi chấm là một công việc, đặt tại ngày hoàn thành. Lead time tính từ lúc tạo, cycle time tính từ lúc bắt đầu làm."
          :legend="[{ name: 'Cycle time', tone: 'ink', dot: true }, { name: 'Lead time', tone: 'soft', dot: true }]"
          :head="['Công việc', 'Ngày xong', 'Lead (ngày)', 'Cycle (ngày)']"
          :rows="flow.data.value.points.map((p) => [`${p.key} ${p.title}`, p.doneDate, fmt(p.leadDays), p.cycleDays == null ? '–' : fmt(p.cycleDays)])"
        >
          <ScatterChart
            label="Lead time và cycle time"
            :points="flowView.points"
            :x-min="flowView.xMin"
            :x-max="flowView.xMax"
            :format-x="fromEpochDay"
            :lines="flow.data.value.summary.p85Cycle != null ? [{ value: flow.data.value.summary.p85Cycle, name: 'Cycle p85', tone: 'ink' }] : []"
          />
        </ChartShell>
      </template>
    </template>

    <!-- Workload -->
    <template v-else-if="view === 'workload'">
      <p v-if="workload.error.value" class="wk-error-line">{{ workload.error.value }}</p>
      <p v-else-if="!workload.data.value" class="wk-muted">Đang tải…</p>
      <section v-else-if="!workload.data.value.rows.length" class="wk-card wk-stack">
        <h2>Không còn việc nào đang mở</h2>
        <p class="wk-muted">Tất cả công việc đã hoàn thành, hoặc dự án chưa có công việc.</p>
      </section>
      <template v-else>
        <div class="wk-filters"><ExportMenu :options="[{ label: 'Khối lượng việc theo người', path: `/api/projects/${whId}/export/workload` }]" /></div>
        <ChartShell
          title="Khối lượng việc theo người"
          note="Công việc chưa hoàn thành, không gồm Epic. Người nhiều việc nhất ở trên cùng."
          :legend="[{ name: 'Đang làm', tone: 'ink', area: true }, { name: 'Cần làm', tone: 'soft', area: true }]"
          :head="['Người', 'Cần làm', 'Đang làm', 'Điểm đang mở']"
          :rows="workload.data.value.rows.map((r) => [personName(r), r.todoIssues, r.inProgressIssues, r.openPoints])"
        >
          <ul class="workload">
            <li v-for="r in workload.data.value.rows" :key="r.userId ?? 'none'" class="workload-row">
              <span class="workload-person">
                <WkAvatar :user="r.fullName ? { fullName: r.fullName, avatarUrl: r.avatarUrl } : null" />
                <span :class="{ 'wk-muted': !r.fullName }">{{ personName(r) }}</span>
              </span>
              <span class="workload-bar" role="img" :aria-label="`${personName(r)}: ${r.inProgressIssues} đang làm, ${r.todoIssues} cần làm`">
                <span class="workload-seg workload-doing" :style="{ flexGrow: r.inProgressIssues }" />
                <span class="workload-seg workload-todo" :style="{ flexGrow: r.todoIssues }" />
                <span :style="{ flexGrow: workloadMax - r.todoIssues - r.inProgressIssues }" />
              </span>
              <span class="workload-count"><b>{{ r.todoIssues + r.inProgressIssues }}</b> việc · {{ r.openPoints }} điểm</span>
            </li>
          </ul>
        </ChartShell>
      </template>
    </template>

    <!-- Bug trend -->
    <template v-else-if="view === 'bugs'">
      <div class="wk-filters">
        <ExportMenu :options="[{ label: `Xu hướng bug (${bugWeeks} tuần)`, path: `/api/projects/${whId}/export/bug-trend?weeks=${bugWeeks}` }]" />
        <select v-model.number="bugWeeks" aria-label="Số tuần">
          <option :value="8">8 tuần</option>
          <option :value="12">12 tuần</option>
          <option :value="26">26 tuần</option>
        </select>
      </div>
      <p v-if="bugs.error.value" class="wk-error-line">{{ bugs.error.value }}</p>
      <p v-else-if="!bugs.data.value" class="wk-muted">Đang tải…</p>
      <template v-else-if="bugNow">
        <div class="wk-stats">
          <div class="wk-stat" :class="{ 'wk-stat-warn': bugNow.open > 0 && bugNow.created > bugNow.resolved }"><strong>{{ bugNow.open }}</strong><span class="wk-small">Bug đang mở</span><span class="wk-muted wk-small">cuối tuần này</span></div>
          <div class="wk-stat"><strong>{{ bugNow.created }}</strong><span class="wk-small">Phát sinh tuần này</span></div>
          <div class="wk-stat"><strong>{{ bugNow.resolved }}</strong><span class="wk-small">Đã xử lý tuần này</span></div>
          <div class="wk-stat"><strong>{{ bugTotal }}</strong><span class="wk-small">Phát sinh trong {{ bugWeeks }} tuần</span></div>
        </div>
        <ChartShell
          title="Xu hướng bug"
          note="Bug mới phát sinh và bug đã xử lý theo tuần (tuần bắt đầu từ thứ Hai). Số bug còn mở cuối mỗi tuần nằm trong chú giải khi rê chuột."
          :legend="[{ name: 'Phát sinh', tone: 'soft', area: true }, { name: 'Đã xử lý', tone: 'ink', area: true }]"
          :head="['Tuần bắt đầu', 'Phát sinh', 'Đã xử lý', 'Còn mở cuối tuần']"
          :rows="bugs.data.value.weeks.map((w) => [w.weekStart, w.created, w.resolved, w.open])"
        >
          <ColumnChart
            label="Bug phát sinh và đã xử lý theo tuần"
            :categories="bugs.data.value.weeks.map((w) => shortDay(w.weekStart))"
            :series="[
              { id: 'created', name: 'Phát sinh', values: bugs.data.value.weeks.map((w) => w.created), tone: 'soft' },
              { id: 'resolved', name: 'Đã xử lý', values: bugs.data.value.weeks.map((w) => w.resolved), tone: 'ink' },
            ]"
          >
            <template #extra="{ index }"><div class="wk-muted wk-small">Còn mở cuối tuần: {{ bugs.data.value.weeks[index].open }}</div></template>
          </ColumnChart>
        </ChartShell>
      </template>
    </template>
  </div>
</template>
