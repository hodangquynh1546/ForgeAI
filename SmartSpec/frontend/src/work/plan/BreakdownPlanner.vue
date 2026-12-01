<script setup>
import { computed, onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { wh } from '../client'
import { useWork } from '../context'
import { AREA_LABELS, AREAS, apiError, FIBONACCI } from './labels'

/**
 * AI chia task: chọn use case của phiên bản đặc tả mới nhất → Claude đề xuất mỗi use case một User Story + các việc
 * con (`POST /api/ai/plan/projects/:id/breakdown`, không ghi gì) → người dùng sửa/bỏ bớt → áp dụng
 * (`/breakdown/apply`: tạo task ở Công việc, gắn use case + phiên bản, dùng lại story đã có).
 */
const { ssId, whId, can, bump, issueLink } = useWork()

// ---- chọn use case
const version = ref(null)
const usecases = ref(null)
const taskCount = ref({}) // lineage → { story, subtasks } đã có ở Công việc
const picked = ref([])
const loadError = ref(null)
async function loadUsecases() {
  try {
    const { data } = await axiosClient.get(`/api/work/projects/${ssId.value}/spec-version`)
    version.value = data?.data ?? null
    if (!version.value) {
      usecases.value = []
      return
    }
    const [res, issues] = await Promise.all([
      axiosClient.get(`/api/usecaseManagement/versions/${version.value.id}/usecases`),
      wh(`/api/projects/${whId.value}/issues?size=500`).catch(() => ({ items: [] })),
    ])
    const counts = {}
    for (const i of issues.items ?? []) {
      const u = i.spec?.usecaseId
      if (!u) continue
      counts[u] ??= { story: 0, subtasks: 0 }
      if (i.type === 'SUB_TASK') counts[u].subtasks++
      else counts[u].story++
    }
    taskCount.value = counts
    usecases.value = (Array.isArray(res.data?.data) ? res.data.data : []).map((u) => ({ id: String(u.lineage_id || u._id), name: u.name }))
    picked.value = usecases.value.filter((u) => !counts[u.id]?.subtasks).map((u) => u.id)
  } catch (e) {
    loadError.value = apiError(e, 'Không tải được use case')
    usecases.value = []
  }
}
onMounted(loadUsecases)
const allPicked = computed({
  get: () => !!usecases.value?.length && picked.value.length === usecases.value.length,
  set: (v) => (picked.value = v ? usecases.value.map((u) => u.id) : []),
})

// ---- đề xuất
const note = ref('')
const language = ref('vi')
const proposing = ref(false)
const error = ref(null)
const proposal = ref(null) // { specVersion, items:[{usecaseId, usecaseName, story, tasks, include}], skipped, costUsd }
async function propose() {
  proposing.value = true
  error.value = null
  result.value = null
  try {
    const { data } = await axiosClient.post(`/api/ai/plan/projects/${ssId.value}/breakdown`, {
      usecaseIds: picked.value, note: note.value || undefined, language: language.value,
    })
    const p = data?.data
    proposal.value = { ...p, items: (p?.items ?? []).map((it) => ({ ...it, include: true, open: true })) }
  } catch (e) {
    error.value = apiError(e, 'AI chưa chia được task')
  } finally {
    proposing.value = false
  }
}
const included = computed(() => (proposal.value?.items ?? []).filter((it) => it.include))
const sumHours = (it) => it.tasks.reduce((t, x) => t + (Number(x.estimateHours) || 0), 0)
const totals = computed(() => ({
  stories: included.value.length,
  tasks: included.value.reduce((t, it) => t + it.tasks.length, 0),
  points: included.value.reduce((t, it) => t + (Number(it.story.storyPoints) || 0), 0),
  hours: included.value.reduce((t, it) => t + sumHours(it), 0),
}))
const addTask = (it) => it.tasks.push({ title: '', description: '', area: 'BE', estimateHours: 4, acceptanceCriteria: '' })

// ---- áp dụng
const applying = ref(false)
const result = ref(null)
async function apply() {
  const items = included.value.map(({ usecaseId, usecaseName, story, tasks }) => ({
    usecaseId, usecaseName, story, tasks: tasks.filter((t) => t.title.trim()),
  }))
  if (!items.length) return
  applying.value = true
  error.value = null
  try {
    const { data } = await axiosClient.post(`/api/ai/plan/projects/${ssId.value}/breakdown/apply`, { specVersion: proposal.value.specVersion, items })
    result.value = data?.data ?? []
    proposal.value = null
    bump()
    loadUsecases()
  } catch (e) {
    error.value = apiError(e, 'Không tạo được task')
  } finally {
    applying.value = false
  }
}
const nameOf = (id) => usecases.value?.find((u) => u.id === id)?.name ?? id
const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 4 })}`
</script>

<template>
  <section class="wk-card wk-stack">
    <div class="wk-between">
      <h2>AI chia task từ use case</h2>
      <span v-if="version" class="wk-small wk-muted">Đặc tả phiên bản {{ version.number }}</span>
    </div>
    <p class="wk-small wk-muted wk-prewrap">
      Mỗi use case thành một User Story và các việc con (≤ 1 ngày công, có lĩnh vực và giờ ước lượng). AI chỉ đề xuất: bạn xem, sửa,
      bỏ bớt rồi mới tạo task. Use case đã có việc con sẽ được bỏ qua.
    </p>
    <p v-if="!can('EDIT_ISSUES')" class="wk-small wk-muted">Bạn cần quyền sửa công việc của dự án để tạo task.</p>

    <template v-if="!proposal">
      <p v-if="loadError" class="wk-error-line">{{ loadError }}</p>
      <p v-else-if="usecases === null" class="wk-muted">Đang tải…</p>
      <p v-else-if="!version" class="wk-muted">Dự án chưa có phiên bản đặc tả hoàn tất.</p>
      <template v-else>
        <label class="wk-row wk-small"><input v-model="allPicked" type="checkbox" /> Chọn tất cả ({{ picked.length }}/{{ usecases.length }})</label>
        <div class="pl-picks">
          <label v-for="u in usecases" :key="u.id" class="wk-row wk-small">
            <input v-model="picked" type="checkbox" :value="u.id" />
            <span>{{ u.name }}</span>
            <span v-if="taskCount[u.id]?.subtasks" class="wk-chip">đã có {{ taskCount[u.id].subtasks }} việc con</span>
            <span v-else-if="taskCount[u.id]?.story" class="wk-chip">đã có story</span>
          </label>
        </div>
        <div class="pl-grid">
          <label class="wk-small">Ghi chú cho AI (tuỳ chọn)
            <textarea v-model="note" rows="2" maxlength="1000" placeholder="Ví dụ: dùng Vue 3 + Express; ưu tiên làm API trước" />
          </label>
          <label class="wk-small">Ngôn ngữ
            <select v-model="language"><option value="vi">Tiếng Việt</option><option value="en">English</option></select>
          </label>
        </div>
        <div class="wk-row">
          <button type="button" class="wk-btn" :disabled="proposing || !picked.length || !can('EDIT_ISSUES')" @click="propose">
            {{ proposing ? 'AI đang chia task… (có thể mất 1–2 phút)' : `Đề xuất cho ${picked.length} use case` }}
          </button>
        </div>
      </template>
    </template>

    <template v-else>
      <div class="pl-sum">
        <span><strong>{{ totals.stories }}</strong> story</span>
        <span><strong>{{ totals.tasks }}</strong> việc con</span>
        <span><strong>{{ totals.points }}</strong> điểm</span>
        <span><strong>{{ totals.hours }}</strong> giờ</span>
        <span class="wk-muted">Chi phí AI {{ usd(proposal.costUsd) }}</span>
      </div>
      <ul v-if="proposal.skipped?.length" class="wk-small wk-muted pl-skipped">
        <li v-for="s in proposal.skipped" :key="s.usecaseId">Bỏ qua “{{ s.name || nameOf(s.usecaseId) }}”: {{ s.reason }}</li>
      </ul>
      <p v-if="!proposal.items.length" class="wk-muted">AI không đề xuất task nào.</p>

      <article v-for="it in proposal.items" :key="it.usecaseId" class="pl-item" :class="{ off: !it.include }">
        <div class="wk-between">
          <label class="wk-row"><input v-model="it.include" type="checkbox" /> <strong>{{ it.usecaseName || nameOf(it.usecaseId) }}</strong></label>
          <span class="wk-row wk-small wk-muted">
            {{ it.tasks.length }} việc · {{ sumHours(it) }} giờ
            <button type="button" class="wk-link" @click="it.open = !it.open">{{ it.open ? 'Thu gọn' : 'Mở' }}</button>
          </span>
        </div>
        <template v-if="it.open && it.include">
          <div class="pl-story">
            <label class="wk-small">User Story<input v-model="it.story.title" maxlength="300" /></label>
            <label class="wk-small pl-narrow">Điểm
              <select v-model.number="it.story.storyPoints"><option v-for="p in FIBONACCI" :key="p" :value="p">{{ p }}</option></select>
            </label>
            <label class="wk-small pl-wide">Mô tả<textarea v-model="it.story.description" rows="2" /></label>
            <label class="wk-small pl-wide">Tiêu chí chấp nhận<textarea v-model="it.story.acceptanceCriteria" rows="3" /></label>
          </div>
          <table class="pl-tasks">
            <thead><tr><th>Việc con</th><th>Lĩnh vực</th><th>Giờ</th><th></th></tr></thead>
            <tbody>
              <tr v-for="(t, j) in it.tasks" :key="j">
                <td>
                  <input v-model="t.title" :aria-label="`Việc con ${j + 1}`" maxlength="300" />
                  <details v-if="t.description || t.acceptanceCriteria" class="wk-small">
                    <summary class="wk-muted">Chi tiết</summary>
                    <textarea v-model="t.description" rows="2" aria-label="Mô tả" />
                    <textarea v-model="t.acceptanceCriteria" rows="2" aria-label="Tiêu chí chấp nhận" />
                  </details>
                </td>
                <td><select v-model="t.area" aria-label="Lĩnh vực"><option v-for="a in AREAS" :key="a" :value="a">{{ AREA_LABELS[a] }}</option></select></td>
                <td><input v-model.number="t.estimateHours" type="number" min="0.5" max="8" step="0.5" class="pl-hours" aria-label="Giờ" /></td>
                <td><button type="button" class="wk-link" :aria-label="`Bỏ việc ${t.title}`" @click="it.tasks.splice(j, 1)">Bỏ</button></td>
              </tr>
            </tbody>
          </table>
          <button type="button" class="wk-link" @click="addTask(it)">+ Thêm việc con</button>
        </template>
      </article>

      <div class="wk-row">
        <button type="button" class="wk-btn" :disabled="applying || !included.length" @click="apply">
          {{ applying ? 'Đang tạo task…' : `Tạo ${totals.stories} story và ${totals.tasks} việc con` }}
        </button>
        <button type="button" class="wk-btn wk-btn-secondary" :disabled="applying" @click="proposal = null">Bỏ đề xuất</button>
      </div>
    </template>

    <p v-if="error" class="wk-error-line">{{ error }}</p>

    <div v-if="result" class="wk-stack pl-result">
      <h3>Đã tạo</h3>
      <ul class="wk-list">
        <li v-for="r in result" :key="r.usecaseId" class="wk-small">
          <router-link v-if="r.storyId" :to="issueLink(r.storyId)">{{ r.storyKey }}</router-link>
          {{ nameOf(r.usecaseId) }}: {{ r.storyCreated ? 'story mới' : 'dùng story có sẵn' }}, {{ r.tasks.length }} việc con
          <span v-for="(e, k) in r.errors" :key="k" class="wk-error-line"> · {{ e }}</span>
        </li>
      </ul>
      <router-link :to="`/project/${ssId}/work/backlog`" class="wk-small">Xem trong Backlog →</router-link>
    </div>
  </section>
</template>

<style scoped>
.pl-picks { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow-y: auto; padding: 6px 8px; border: 1px solid var(--border); border-radius: 12px; }
.pl-grid { display: grid; grid-template-columns: 1fr 160px; gap: 10px; }
.pl-grid label, .pl-story label { display: flex; flex-direction: column; gap: 4px; color: var(--muted); }
.pl-sum { display: flex; gap: 16px; flex-wrap: wrap; font-size: 13px; }
.pl-skipped { margin: 0; padding-left: 18px; }
.pl-item { border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.pl-item.off { opacity: 0.55; }
.pl-story { display: grid; grid-template-columns: 1fr 90px; gap: 8px; }
.pl-wide { grid-column: 1 / -1; }
.pl-tasks { width: 100%; border-collapse: collapse; font-size: 13px; }
.pl-tasks th { text-align: left; font-weight: 500; font-size: 12px; color: var(--muted); padding: 4px 6px; border-bottom: 1px solid var(--border); }
.pl-tasks td { padding: 4px 6px; vertical-align: top; border-bottom: 1px solid var(--border); }
.pl-tasks td:first-child { width: 100%; }
.pl-tasks input:not(.pl-hours), .pl-tasks textarea { width: 100%; }
.pl-tasks textarea { margin-top: 4px; }
.pl-hours { width: 64px; }
.pl-result h3 { font-size: 14px; margin: 0; }
textarea, input, select { font: inherit; font-size: 13px; }
@media (max-width: 640px) { .pl-grid, .pl-story { grid-template-columns: 1fr; } }
</style>
