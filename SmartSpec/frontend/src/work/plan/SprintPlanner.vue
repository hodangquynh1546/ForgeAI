<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { wh } from '../client'
import { useWork } from '../context'
import { PRIORITY_LABELS, localIsoDate } from '../labels'
import { apiError } from './labels'

/**
 * AI lập sprint: Claude chọn việc từ backlog (việc chưa vào sprint, Cần làm, không bị chặn) vừa với năng lực (mặc định =
 * vận tốc 3 sprint gần nhất), đề xuất người làm và lý do (`POST /api/ai/plan/projects/:id/sprint`). Người lập kế hoạch
 * duyệt: đổi người, bỏ/thêm việc, đặt tên, mục tiêu, ngày → `/sprint/apply` tạo sprint **chưa bắt đầu** (hoặc đưa vào
 * một sprint tương lai có sẵn) và giao việc. AI không đổi trạng thái việc, không bắt đầu sprint.
 */
const { ssId, whId, members, can, bump } = useWork()

const opts = reactive({ capacityPoints: '', days: 14, note: '' })
const proposing = ref(false)
const error = ref(null)
const plan = ref(null) // đề xuất đang duyệt
const backlog = ref([]) // việc có thể thêm tay
const futureSprints = ref([])

async function loadBacklog() {
  const [list, sprints] = await Promise.all([
    wh(`/api/projects/${whId.value}/issues?unplanned=true&status=TO_DO&sort=rank&size=100`).catch(() => ({ items: [] })),
    wh(`/api/projects/${whId.value}/sprints?status=FUTURE`).catch(() => []),
  ])
  backlog.value = (list.items ?? []).filter((i) => i.type !== 'SUB_TASK' && i.type !== 'EPIC' && !i.blocked)
  futureSprints.value = Array.isArray(sprints) ? sprints : sprints?.items ?? []
}
onMounted(loadBacklog)

// Cộng n ngày vào một ngày dạng YYYY-MM-DD (tính theo lịch, không theo múi giờ).
const addDays = (iso, n) => {
  const d = new Date(Date.UTC(...iso.split('-').map((x, i) => Number(x) - (i === 1 ? 1 : 0))) + n * 86_400_000)
  return d.toISOString().slice(0, 10)
}

async function propose() {
  proposing.value = true
  error.value = null
  result.value = null
  try {
    const { data } = await axiosClient.post(`/api/ai/plan/projects/${ssId.value}/sprint`, {
      capacityPoints: opts.capacityPoints || undefined, days: opts.days || undefined, note: opts.note || undefined,
    })
    const p = data?.data ?? {}
    const start = localIsoDate()
    plan.value = {
      ...p,
      target: '',
      startDate: start,
      endDate: addDays(start, Math.max(1, Number(opts.days) || 14) - 1),
      capacity: p.capacityPoints ?? null,
      issues: (p.issues ?? []).map((i) => ({ ...i })),
    }
    await loadBacklog()
  } catch (e) {
    error.value = apiError(e, 'AI chưa lập được sprint')
  } finally {
    proposing.value = false
  }
}

const total = computed(() => (plan.value?.issues ?? []).reduce((t, i) => t + (Number(i.points) || 0), 0))
const overload = computed(() => plan.value?.capacity && total.value > plan.value.capacity)
const notInPlan = computed(() => {
  const ids = new Set((plan.value?.issues ?? []).map((i) => i.id))
  return backlog.value.filter((i) => !ids.has(i.id))
})
const extra = ref('')
function addExtra() {
  const i = backlog.value.find((x) => x.id === extra.value)
  if (!i) return
  plan.value.issues.push({ id: i.id, key: i.key, title: i.title, points: i.storyPoints ?? 0, assigneeId: i.assignee?.id ?? null, reason: 'Thêm tay' })
  extra.value = ''
}
// Điểm đang mở của mỗi người + phần được giao trong kế hoạch này, để thấy ai bị dồn việc.
const load = computed(() => {
  const m = {}
  for (const i of plan.value?.issues ?? []) if (i.assigneeId) m[i.assigneeId] = (m[i.assigneeId] ?? 0) + (Number(i.points) || 0)
  return m
})
const nameOf = (id) => (members.value ?? []).find((m) => m.userId === id)?.fullName ?? 'Chưa giao'

const applying = ref(false)
const result = ref(null)
async function apply() {
  applying.value = true
  error.value = null
  const p = plan.value
  try {
    const { data } = await axiosClient.post(`/api/ai/plan/projects/${ssId.value}/sprint/apply`, {
      sprintId: p.target || undefined,
      name: p.name, goal: p.goal, startDate: p.startDate, endDate: p.endDate, capacityPoints: p.capacity || null,
      issues: p.issues.map((i) => ({ id: i.id, assigneeId: i.assigneeId || null })),
    })
    result.value = data?.data ?? null
    plan.value = null
    bump()
    loadBacklog()
  } catch (e) {
    error.value = apiError(e, 'Không tạo được sprint')
  } finally {
    applying.value = false
  }
}
const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })}`
</script>

<template>
  <section class="wk-card wk-stack">
    <h2>AI lập sprint</h2>
    <p class="wk-small wk-muted wk-prewrap">
      AI chọn việc từ backlog (chưa vào sprint, đang Cần làm, không bị chặn) cho vừa năng lực nhóm và đề xuất người làm. Bạn duyệt
      rồi mới tạo sprint; sprint tạo ra chưa bắt đầu, bạn bắt đầu ở trang Sprint khi đã sẵn sàng.
    </p>
    <p v-if="!can('MANAGE_SPRINTS')" class="wk-small wk-muted">Chỉ Product Owner, Scrum Master hoặc quản lý dự án lập được sprint.</p>

    <template v-if="!plan">
      <div class="sp-grid">
        <label class="wk-small">Năng lực (điểm)
          <input v-model.number="opts.capacityPoints" type="number" min="1" placeholder="Theo vận tốc" />
        </label>
        <label class="wk-small">Độ dài (ngày)
          <input v-model.number="opts.days" type="number" min="1" max="31" />
        </label>
        <label class="wk-small sp-wide">Ghi chú cho AI (tuỳ chọn)
          <textarea v-model="opts.note" rows="2" maxlength="1000" placeholder="Ví dụ: ưu tiên luồng đăng nhập; An nghỉ 2 ngày" />
        </label>
      </div>
      <p class="wk-small wk-muted">Backlog đang có {{ backlog.length }} việc có thể đưa vào sprint.</p>
      <div class="wk-row">
        <button type="button" class="wk-btn" :disabled="proposing || !backlog.length || !can('MANAGE_SPRINTS')" @click="propose">
          {{ proposing ? 'AI đang lập sprint…' : 'Đề xuất sprint' }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="sp-grid">
        <label class="wk-small sp-wide">Đưa vào
          <select v-model="plan.target">
            <option value="">Sprint mới</option>
            <option v-for="s in futureSprints" :key="s.id" :value="s.id">{{ s.name }} (chưa bắt đầu)</option>
          </select>
        </label>
        <template v-if="!plan.target">
          <label class="wk-small">Tên sprint<input v-model="plan.name" maxlength="100" /></label>
          <label class="wk-small">Năng lực (điểm)<input v-model.number="plan.capacity" type="number" min="1" /></label>
          <label class="wk-small">Bắt đầu<input v-model="plan.startDate" type="date" /></label>
          <label class="wk-small">Kết thúc<input v-model="plan.endDate" type="date" /></label>
          <label class="wk-small sp-wide">Mục tiêu<textarea v-model="plan.goal" rows="2" maxlength="1000" /></label>
        </template>
      </div>

      <div class="sp-sum" :class="{ over: overload }">
        <strong>{{ total }}</strong> điểm / năng lực {{ plan.capacity ?? 'chưa đặt' }}
        <template v-if="plan.velocity != null"> · vận tốc gần đây {{ plan.velocity }}</template>
        <template v-if="overload"> · vượt năng lực {{ total - plan.capacity }} điểm</template>
        <span class="wk-muted"> · chi phí AI {{ usd(plan.costUsd) }}</span>
      </div>

      <table class="sp-table">
        <thead><tr><th>Việc</th><th class="num">Điểm</th><th>Người làm</th><th>Lý do của AI</th><th></th></tr></thead>
        <tbody>
          <tr v-for="(i, k) in plan.issues" :key="i.id">
            <td><span class="wk-key">{{ i.key }}</span> {{ i.title }}</td>
            <td class="num">{{ i.points || '–' }}</td>
            <td>
              <select v-model="i.assigneeId" :aria-label="`Người làm ${i.key}`">
                <option :value="null">Chưa giao</option>
                <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
              </select>
            </td>
            <td class="wk-small wk-muted">{{ i.reason }}</td>
            <td><button type="button" class="wk-link" :aria-label="`Bỏ ${i.key}`" @click="plan.issues.splice(k, 1)">Bỏ</button></td>
          </tr>
        </tbody>
      </table>
      <div v-if="notInPlan.length" class="wk-row">
        <select v-model="extra" aria-label="Thêm việc từ backlog">
          <option value="">Thêm việc khác từ backlog…</option>
          <option v-for="i in notInPlan" :key="i.id" :value="i.id">{{ i.key }} · {{ i.title }} ({{ i.storyPoints ?? '?' }} điểm, {{ PRIORITY_LABELS[i.priority] }})</option>
        </select>
        <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="!extra" @click="addExtra">Thêm</button>
      </div>

      <div v-if="Object.keys(load).length" class="wk-small">
        <span class="wk-muted">Phân bổ: </span>
        <span v-for="(pts, id) in load" :key="id" class="wk-chip">{{ nameOf(id) }} {{ pts }} điểm</span>
      </div>
      <div v-if="plan.risks?.length" class="wk-stack sp-notes">
        <strong class="wk-small">Rủi ro AI nhận thấy</strong>
        <ul class="wk-small"><li v-for="(r, k) in plan.risks" :key="k">{{ r }}</li></ul>
      </div>
      <div v-if="plan.trimmed?.length" class="wk-stack sp-notes">
        <strong class="wk-small">Đã bỏ khỏi đề xuất (vượt năng lực hoặc không hợp lệ)</strong>
        <ul class="wk-small"><li v-for="(r, k) in plan.trimmed" :key="k">{{ r }}</li></ul>
      </div>

      <div class="wk-row">
        <button type="button" class="wk-btn" :disabled="applying || !plan.issues.length" @click="apply">
          {{ applying ? 'Đang tạo…' : plan.target ? `Đưa ${plan.issues.length} việc vào sprint` : `Tạo sprint với ${plan.issues.length} việc` }}
        </button>
        <button type="button" class="wk-btn wk-btn-secondary" :disabled="applying" @click="plan = null">Bỏ đề xuất</button>
      </div>
    </template>

    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <div v-if="result" class="wk-stack">
      <p class="wk-small">
        Đã đưa {{ result.added }} việc vào sprint, giao {{ result.assigned }} việc.
        <router-link :to="`/project/${ssId}/work/sprints/${result.sprintId}`">Mở sprint để xem và bắt đầu →</router-link>
      </p>
      <p v-for="(e, k) in result.errors" :key="k" class="wk-error-line">{{ e }}</p>
    </div>
  </section>
</template>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 10px; }
.sp-grid label { display: flex; flex-direction: column; gap: 4px; color: var(--muted); }
.sp-wide { grid-column: 1 / -1; }
.sp-sum { font-size: 13px; }
.sp-sum.over { color: var(--danger); }
.sp-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.sp-table th { text-align: left; font-weight: 500; font-size: 12px; color: var(--muted); padding: 4px 6px; border-bottom: 1px solid var(--border); }
.sp-table td { padding: 6px; border-bottom: 1px solid var(--border); vertical-align: top; }
.sp-table .num { text-align: right; font-variant-numeric: tabular-nums; }
.sp-notes ul { margin: 0; padding-left: 18px; }
textarea, input, select { font: inherit; font-size: 13px; }
@media (max-width: 640px) { .sp-table th:nth-child(4), .sp-table td:nth-child(4) { display: none; } }
</style>
