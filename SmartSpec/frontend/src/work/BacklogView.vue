<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { ISSUE_PRIORITIES, ISSUE_TYPES, PRIORITY_LABELS, REFINEMENT_LABELS, REFINEMENTS, TYPE_LABELS } from './labels'
import IssueRow from './IssueRow.vue'
import ExportMenu from './ExportMenu.vue'
import { deleteIssue, setIssueAssignee, setIssuePriority, setIssueStatus } from './issueOps'

const PAGE_SIZE = 200
/** Sub-task cần công việc cha nên được tạo ở trang của công việc cha. */
const QUICK_TYPES = ISSUE_TYPES.filter((t) => t !== 'SUB_TASK')
const NO_FILTERS = { q: '', type: '', status: '', priority: '', assignee: '', epicId: '', label: '', refinement: '', showSubtasks: true, unplanned: false }

const { whId, project, members, workflow, can, tick, bump } = useWork()
const at = (suffix) => computed(() => (whId.value ? `/api/projects/${whId.value}${suffix}` : null))
const { data: labels } = useResource(at('/issue-labels'))
const { data: epics } = useResource(at(`/issues?type=EPIC&size=${PAGE_SIZE}`))

const filters = reactive({ ...NO_FILTERS })
const debouncedQ = ref('')
let qTimer = null
watch(
  () => filters.q,
  (q) => {
    clearTimeout(qTimer)
    qTimer = setTimeout(() => (debouncedQ.value = q), 300)
  },
)
const groupByEpic = ref(false)
// Bộ lọc ít dùng nằm trong hàng mở rộng; số trên nút = số bộ lọc đang bật trong hàng đó (kể cả khi hàng đang đóng).
const moreCount = computed(
  () => ['priority', 'epicId', 'refinement', 'label'].filter((k) => filters[k]).length + (filters.unplanned ? 1 : 0) + (filters.showSubtasks ? 0 : 1),
)
const moreOpen = ref(false)

function buildQuery(f) {
  const p = new URLSearchParams({ size: String(PAGE_SIZE) })
  if (f.q.trim()) p.set('q', f.q.trim())
  if (f.type) p.set('type', f.type)
  else if (!f.showSubtasks) QUICK_TYPES.forEach((t) => p.append('type', t))
  if (f.status) p.set('status', f.status)
  if (f.priority) p.set('priority', f.priority)
  if (f.assignee === 'UNASSIGNED') p.set('unassigned', 'true')
  else if (f.assignee) p.set('assigneeId', f.assignee)
  if (f.epicId) p.set('epicId', f.epicId)
  if (f.label) p.set('label', f.label)
  if (f.refinement) p.set('refinement', f.refinement)
  if (f.unplanned) p.set('unplanned', 'true')
  return p.toString()
}
const query = computed(() => buildQuery({ ...filters, q: debouncedQ.value }))
const filtered = computed(() => query.value !== buildQuery(NO_FILTERS))
// Xuất dùng đúng bộ lọc của danh sách (mọi trang, không chỉ trang đang xem).
const exportQuery = computed(() => {
  const p = new URLSearchParams(query.value)
  p.delete('size')
  return p.toString()
})
// Thứ tự backlog chỉ có nghĩa trên toàn bộ danh sách, nên chỉ cho kéo thả khi không lọc và không nhóm.
const canDrag = computed(() => can('MANAGE_BACKLOG') && !filtered.value && !groupByEpic.value)

const items = ref(null)
const total = ref(0)
const loadError = ref(null)
const actionError = ref(null)
let seq = 0
async function load() {
  if (!whId.value) return
  const mine = ++seq
  try {
    const page = await wh(`/api/projects/${whId.value}/issues?${query.value}`)
    if (mine !== seq) return
    items.value = page.items
    total.value = page.total
    loadError.value = null
  } catch (e) {
    if (mine === seq) loadError.value = errorMessage(e)
  }
}
watch([whId, query, tick], load, { immediate: true })
const changed = () => bump()

function clearFilters() {
  Object.assign(filters, NO_FILTERS)
  debouncedQ.value = ''
}

/** Thả `movedId` ngay trước `targetId` (null = cuối danh sách). */
async function move(movedId, targetId) {
  if (!items.value || movedId === targetId) return
  const others = items.value.filter((i) => i.id !== movedId)
  const at = targetId === null ? others.length : others.findIndex((i) => i.id === targetId)
  if (at < 0) return
  const moved = items.value.find((i) => i.id === movedId)
  if (!moved) return
  const afterIssueId = at > 0 ? others[at - 1].id : null
  items.value = [...others.slice(0, at), moved, ...others.slice(at)]
  actionError.value = null
  try {
    await wh(`/api/issues/${movedId}/rank`, { method: 'PUT', body: { afterIssueId } })
  } catch (e) {
    actionError.value = errorMessage(e)
    load()
  }
}
const dropEndOver = ref(false)
function dropEnd(e) {
  e.preventDefault()
  dropEndOver.value = false
  move(e.dataTransfer.getData('text/plain'), null)
}

const groups = computed(() => {
  if (!items.value) return []
  // Việc có cha nằm trong danh sách thì hiện lồng dưới cha (▸), không lặp lại ở cấp gốc.
  const ids = new Set(items.value.map((i) => i.id))
  const roots = items.value.filter((i) => !(i.parent && ids.has(i.parent.id)))
  if (!groupByEpic.value) return [{ key: 'all', title: null, issues: roots }]
  const byEpic = new Map()
  for (const issue of roots) {
    const epic = issue.type === 'EPIC' ? issue : issue.epic
    const key = epic?.id ?? 'none'
    if (!byEpic.has(key)) byEpic.set(key, { key, title: epic ? `${epic.key} · ${epic.title}` : 'Không thuộc Epic nào', issues: [] })
    byEpic.get(key).issues.push(issue)
  }
  return [...byEpic.values()].sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : 0))
})

// Chọn nhiều để sửa hàng loạt. Giữ Shift khi bấm để chọn cả đoạn từ ô bấm trước.
const canBulk = computed(() => can('EDIT_ISSUES'))
const selected = ref(new Set())
let lastPicked = null
const visibleIds = computed(() => groups.value.flatMap((g) => g.issues.map((i) => i.id)))
const allSelected = computed(() => visibleIds.value.length > 0 && visibleIds.value.every((id) => selected.value.has(id)))
function pick(id, on, shift) {
  const next = new Set(selected.value)
  const ids = visibleIds.value
  const a = ids.indexOf(lastPicked)
  const b = ids.indexOf(id)
  const range = shift && a >= 0 && b >= 0 ? ids.slice(Math.min(a, b), Math.max(a, b) + 1) : [id]
  range.forEach((x) => (on ? next.add(x) : next.delete(x)))
  lastPicked = id
  selected.value = next
}
const toggleAll = () => (selected.value = allSelected.value ? new Set() : new Set(visibleIds.value))
const clearSelection = () => (selected.value = new Set())
// Đổi bộ lọc thì bỏ những việc không còn hiện trong danh sách.
watch(visibleIds, (ids) => {
  const keep = new Set(ids)
  if ([...selected.value].some((id) => !keep.has(id))) selected.value = new Set([...selected.value].filter((id) => keep.has(id)))
})
const { data: sprints } = useResource(at('/sprints'))
const openSprints = computed(() => (sprints.value ?? []).filter((s) => s.status === 'ACTIVE' || s.status === 'FUTURE'))
const bulk = reactive({ busy: false, done: 0, total: 0, note: null })
async function runBulk(label, fn) {
  const ids = [...selected.value]
  if (!ids.length) return
  Object.assign(bulk, { busy: true, done: 0, total: ids.length, note: null })
  actionError.value = null
  const failed = []
  for (const id of ids) {
    try {
      await fn(id)
    } catch (e) {
      failed.push(`${items.value?.find((i) => i.id === id)?.key ?? id}: ${errorMessage(e)}`)
    }
    bulk.done++
  }
  bulk.busy = false
  bulk.note = failed.length ? null : label(ids.length)
  if (failed.length) actionError.value = `Không cập nhật được ${failed.length}/${ids.length} công việc. ${failed.slice(0, 3).join('; ')}`
  if (!failed.length) clearSelection()
  changed()
}
const bulkPriority = (p) => p && runBulk((n) => `Đã đổi độ ưu tiên của ${n} công việc thành "${PRIORITY_LABELS[p]}".`, (id) => setIssuePriority(id, p))
const bulkStatus = (s) => s && runBulk((n) => `Đã chuyển ${n} công việc sang "${workflow.value.names[s] ?? s}".`, (id) => setIssueStatus(id, s))
const bulkAssign = (v) => v && runBulk((n) => (v === 'NONE' ? `Đã bỏ giao ${n} công việc.` : `Đã giao ${n} công việc cho ${members.value?.find((m) => m.userId === v)?.fullName ?? ''}.`), (id) => setIssueAssignee(id, v === 'NONE' ? null : v))
async function bulkSprint(sprintId) {
  if (!sprintId) return
  const ids = [...selected.value]
  const sprint = openSprints.value.find((s) => s.id === sprintId)
  Object.assign(bulk, { busy: true, done: 0, total: ids.length, note: null })
  actionError.value = null
  try {
    await wh(`/api/sprints/${sprintId}/issues`, { method: 'POST', body: { issueIds: ids, includeChildren: true } })
    bulk.note = `Đã đưa ${ids.length} công việc vào ${sprint?.name ?? 'Sprint'}.`
    clearSelection()
  } catch (e) {
    actionError.value = errorMessage(e)
  } finally {
    bulk.busy = false
    changed()
  }
}
async function bulkDelete() {
  const n = selected.value.size
  if (!(await appConfirm(`Xoá ${n} công việc đã chọn? Lịch sử được giữ nhưng các công việc này biến mất khỏi Backlog.`, { title: 'Xoá hàng loạt', confirmLabel: `Xoá ${n} công việc`, danger: true }))) return
  runBulk((n) => `Đã xoá ${n} công việc.`, deleteIssue)
}
const resetSelect = (e) => (e.target.value = '')

// Thêm nhanh
const quick = reactive({ type: 'TASK', title: '', busy: false, error: null })
async function quickCreate() {
  if (!quick.title.trim()) return
  quick.busy = true
  quick.error = null
  try {
    await wh(`/api/projects/${whId.value}/issues`, { method: 'POST', body: { type: quick.type, title: quick.title } })
    quick.title = ''
    changed()
  } catch (e) {
    quick.error = errorMessage(e)
  } finally {
    quick.busy = false
  }
}
</script>

<template>
  <section class="wk-card wk-stack">
    <div class="wk-between">
      <h2>Product Backlog <span v-if="items" class="wk-muted wk-small">({{ total }} công việc)</span></h2>
      <div class="wk-row">
        <label class="wk-check"><input v-model="groupByEpic" type="checkbox" /> Nhóm theo Epic</label>
        <ExportMenu :options="[{ label: 'Công việc (theo bộ lọc hiện tại)', path: `/api/projects/${whId}/export/issues?${exportQuery}` }]" :print="false" />
      </div>
    </div>

    <form v-if="can('EDIT_ISSUES')" class="wk-row" @submit.prevent="quickCreate">
      <select v-model="quick.type" aria-label="Loại công việc">
        <option v-for="t in QUICK_TYPES" :key="t" :value="t">{{ TYPE_LABELS[t] }}</option>
      </select>
      <input v-model="quick.title" type="text" placeholder="Thêm công việc vào cuối Backlog…" maxlength="255" aria-label="Tiêu đề" style="flex: 1" />
      <button type="submit" class="wk-btn" :disabled="quick.busy || !quick.title.trim()">Thêm</button>
      <span v-if="quick.error" class="wk-error-line">{{ quick.error }}</span>
    </form>

    <div class="wk-sticky-bar bl-filters">
      <div class="wk-filters">
        <input v-model="filters.q" type="search" :placeholder="`Tìm theo tiêu đề hoặc mã (${project?.key || 'ABC'}-12)…`" aria-label="Tìm kiếm" />
        <select v-model="filters.type" aria-label="Loại">
          <option value="">Mọi loại</option>
          <option v-for="t in ISSUE_TYPES" :key="t" :value="t">{{ TYPE_LABELS[t] }}</option>
        </select>
        <select v-model="filters.status" aria-label="Trạng thái">
          <option value="">Mọi trạng thái</option>
          <option v-for="s in workflow.enabled" :key="s" :value="s">{{ workflow.names[s] }}</option>
        </select>
        <select v-model="filters.assignee" aria-label="Người phụ trách">
          <option value="">Mọi người</option>
          <option value="UNASSIGNED">Chưa giao</option>
          <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
        </select>
        <button
          type="button"
          class="wk-btn wk-btn-secondary wk-btn-small bl-more"
          :class="{ on: moreOpen }"
          :aria-expanded="moreOpen"
          @click="moreOpen = !moreOpen"
        >
          Bộ lọc khác<span v-if="moreCount" class="bl-count">{{ moreCount }}</span> <span aria-hidden="true">{{ moreOpen ? '▴' : '▾' }}</span>
        </button>
        <button v-if="filtered" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="clearFilters">Xóa bộ lọc</button>
      </div>
      <div v-if="moreOpen" class="wk-filters bl-more-row">
        <select v-model="filters.priority" aria-label="Độ ưu tiên">
          <option value="">Mọi độ ưu tiên</option>
          <option v-for="p in ISSUE_PRIORITIES" :key="p" :value="p">{{ PRIORITY_LABELS[p] }}</option>
        </select>
        <select v-model="filters.epicId" aria-label="Epic">
          <option value="">Mọi Epic</option>
          <option v-for="e in epics?.items ?? []" :key="e.id" :value="e.id">{{ e.key }} · {{ e.title }}</option>
        </select>
        <select v-model="filters.refinement" aria-label="Làm rõ">
          <option value="">Mọi mức làm rõ</option>
          <option v-for="r in REFINEMENTS" :key="r" :value="r">{{ REFINEMENT_LABELS[r] }}</option>
        </select>
        <select v-model="filters.label" aria-label="Nhãn">
          <option value="">Mọi nhãn</option>
          <option v-for="l in labels ?? []" :key="l" :value="l">{{ l }}</option>
        </select>
        <label class="wk-check"><input v-model="filters.unplanned" type="checkbox" /> Chưa vào Sprint</label>
        <label class="wk-check"><input v-model="filters.showSubtasks" type="checkbox" /> Hiện Sub-task</label>
      </div>
    </div>

    <div v-if="canBulk && selected.size" class="bl-bulk" role="toolbar" aria-label="Thao tác hàng loạt">
      <strong>Đã chọn {{ selected.size }}</strong>
      <select :disabled="bulk.busy" aria-label="Đổi độ ưu tiên" @change="bulkPriority($event.target.value); resetSelect($event)">
        <option value="">Độ ưu tiên…</option>
        <option v-for="p in ISSUE_PRIORITIES" :key="p" :value="p">{{ PRIORITY_LABELS[p] }}</option>
      </select>
      <select :disabled="bulk.busy" aria-label="Đổi trạng thái" @change="bulkStatus($event.target.value); resetSelect($event)">
        <option value="">Trạng thái…</option>
        <option v-for="st in workflow.enabled" :key="st" :value="st">{{ workflow.names[st] }}</option>
      </select>
      <select :disabled="bulk.busy" aria-label="Giao cho" @change="bulkAssign($event.target.value); resetSelect($event)">
        <option value="">Giao cho…</option>
        <option value="NONE">Bỏ giao</option>
        <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
      </select>
      <select v-if="can('MANAGE_SPRINTS') || can('MANAGE_BACKLOG')" :disabled="bulk.busy || !openSprints.length" :title="openSprints.length ? '' : 'Chưa có Sprint đang chạy hoặc sắp tới'" aria-label="Đưa vào Sprint" @change="bulkSprint($event.target.value); resetSelect($event)">
        <option value="">{{ openSprints.length ? 'Đưa vào Sprint…' : 'Chưa có Sprint' }}</option>
        <option v-for="sp in openSprints" :key="sp.id" :value="sp.id">{{ sp.name }}{{ sp.status === 'ACTIVE' ? ' (đang chạy)' : '' }}</option>
      </select>
      <button v-if="can('MANAGE_BACKLOG')" type="button" class="wk-btn wk-btn-danger wk-btn-small" :disabled="bulk.busy" @click="bulkDelete">Xoá</button>
      <span v-if="bulk.busy" class="wk-muted wk-small">Đang cập nhật {{ bulk.done }}/{{ bulk.total }}…</span>
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small bl-bulk-clear" :disabled="bulk.busy" @click="clearSelection">Bỏ chọn</button>
    </div>
    <p v-if="bulk.note && !selected.size" class="bl-note" role="status">{{ bulk.note }}</p>

    <p v-if="loadError || actionError" class="wk-error-line">{{ loadError || actionError }}</p>
    <p v-if="items === null && !loadError" class="wk-muted">Đang tải…</p>
    <p v-if="items?.length === 0" class="wk-muted">{{ filtered ? 'Không có công việc nào khớp bộ lọc.' : 'Backlog đang trống. Hãy thêm công việc đầu tiên ở trên.' }}</p>
    <p v-if="items && total > items.length" class="wk-info wk-card">Đang hiển thị {{ items.length }}/{{ total }} công việc đầu tiên. Hãy dùng bộ lọc để thu hẹp danh sách.</p>
    <div v-if="items?.length" class="bl-hint">
      <label v-if="canBulk" class="wk-check"><input type="checkbox" :checked="allSelected" @change="toggleAll" /> Chọn tất cả</label>
      <span class="wk-muted wk-small">
        <template v-if="canBulk">Tích ô ở đầu dòng để sửa nhiều công việc cùng lúc (giữ Shift để chọn cả đoạn).</template>
        <template v-if="canDrag && items.length > 1"> Kéo biểu tượng ⠿ để sắp xếp thứ tự ưu tiên.</template>
      </span>
    </div>

    <div v-for="group in groups" :key="group.key">
      <h3 v-if="group.title" style="margin: 8px 0 2px">{{ group.title }}</h3>
      <ul class="wk-list">
        <IssueRow v-for="issue in group.issues" :key="issue.id" :issue="issue" :draggable="canDrag" :selectable="canBulk" :selected="selected.has(issue.id)" @select="pick" @changed="changed" @error="actionError = $event" @move="move" />
        <li
          v-if="canDrag"
          class="wk-drop-end"
          :class="{ 'drop-target': dropEndOver }"
          @dragover.prevent="dropEndOver = true"
          @dragleave="dropEndOver = false"
          @drop="dropEnd"
        />
      </ul>
    </div>
  </section>
</template>

<style scoped>
.bl-filters { display: flex; flex-direction: column; gap: 6px; }
.bl-filters .wk-filters input[type='search'] { flex: 1 1 260px; }
.bl-filters .wk-btn-small { height: 32px; }
.bl-more { display: inline-flex; align-items: center; gap: 6px; }
.bl-more.on { background: var(--sunken); }
.bl-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid var(--ink); border-radius: var(--radius-field, 8px); background: var(--sunken); position: sticky; top: 0; z-index: 5; }
.bl-bulk select { height: 32px; padding-block: 0 !important; font-size: 12.5px; max-width: 170px; }
.bl-bulk-clear { margin-left: auto; }
.bl-hint { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.bl-note { margin: 0; font-size: 12.5px; color: var(--success); }
.bl-count { min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; background: var(--ink); color: var(--ink-text); font-size: 11px; line-height: 18px; text-align: center; }
</style>
