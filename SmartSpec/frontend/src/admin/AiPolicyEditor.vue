<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { METRIC_LABELS, PERIOD_LABELS, fmtNumber, fmtUsd } from './shared'

/**
 * Chỉnh giới hạn AI riêng của một tài khoản: bật/tắt AI, chỉ dùng AI trong một số dự án, trần lệnh gọi / token / chi phí /
 * task giao cho AI theo ngày, tuần, tháng (ô trống = không giới hạn). `used` (tuỳ chọn) hiện mức đã dùng cạnh từng ô.
 * Máy chủ ép các giới hạn này ở Cổng AI và khi giao task cho AI (`/api/admin/users/:id/ai-policy`).
 */
const policy = defineModel({ type: Object, required: true })
const props = defineProps({
  projects: { type: Array, default: () => [] }, // [{ id, name, member?: boolean }]
  used: { type: Object, default: null }, // { day: {calls,tokens,costUsd,runs}, week, month }
  compact: { type: Boolean, default: false },
  plan: { type: Boolean, default: false }, // dùng cho gói tài khoản: bỏ phần chọn dự án, câu chữ theo gói
})

const PERIODS = Object.keys(PERIOD_LABELS)
const METRICS = Object.keys(METRIC_LABELS)
const q = ref('')
const shownProjects = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return props.projects
    .filter((p) => !needle || p.name.toLowerCase().includes(needle))
    .sort((a, b) => Number(!!b.member) - Number(!!a.member) || a.name.localeCompare(b.name))
})
const selected = computed(() => new Set(policy.value.projectIds))
function toggleProject(id) {
  const next = new Set(policy.value.projectIds)
  next.has(id) ? next.delete(id) : next.add(id)
  policy.value = { ...policy.value, projectIds: [...next] }
}
// Ô nhập giữ bản nháp riêng (v-model, cập nhật ngay khi gõ); chỉ số hợp lệ mới được đẩy lên chính sách. Khi chính sách đổi
// từ ngoài (tải lại, bỏ mọi giới hạn) thì bản nháp đồng bộ theo.
const draft = reactive(Object.fromEntries(PERIODS.map((p) => [p, Object.fromEntries(METRICS.map((m) => [m, '']))])))
function syncDraft(limits) {
  for (const p of PERIODS) for (const m of METRICS) {
    const v = limits?.[p]?.[m]
    const next = v === null || v === undefined ? '' : v
    if (draft[p][m] !== next && !(draft[p][m] !== '' && Number(draft[p][m]) === next)) draft[p][m] = next
  }
}
watch(() => policy.value.limits, syncDraft, { immediate: true, deep: true })
watch(draft, () => {
  const limits = {}
  for (const p of PERIODS) {
    limits[p] = {}
    for (const m of METRICS) {
      const raw = draft[p][m]
      if (raw === '' || raw === null || raw === undefined) continue
      const n = Number(raw)
      if (Number.isFinite(n) && n >= 0) limits[p][m] = n
    }
  }
  if (JSON.stringify(limits) !== JSON.stringify(policy.value.limits ?? {})) policy.value = { ...policy.value, limits }
}, { deep: true })
const usedOf = (period, metric) => {
  const u = props.used?.[period]
  if (!u) return null
  return { calls: u.calls, tokens: u.tokens, cost_usd: u.costUsd, runs: u.runs }[metric]
}
const over = (period, metric) => {
  const lim = policy.value.limits?.[period]?.[metric]
  const u = usedOf(period, metric)
  return lim != null && u != null && u >= lim
}
const fmtUsed = (metric, v) => (metric === 'cost_usd' ? fmtUsd(v) : fmtNumber(v))
</script>

<template>
  <div class="pe">
    <label class="pe-switch">
      <input v-model="policy.aiEnabled" type="checkbox" />
      <span><strong>Cho phép dùng AI</strong><small v-if="plan">Tắt: tài khoản dùng gói này không dùng được tính năng AI nào.</small><small v-else>Tắt: mọi tính năng AI (sinh đặc tả, Copilot, AI lập kế hoạch, giao task cho AI) đều bị chặn với tài khoản này.</small></span>
    </label>

    <fieldset v-if="!plan" class="pe-block" :disabled="!policy.aiEnabled">
      <legend>Dùng AI trong dự án nào</legend>
      <div class="wk-row">
        <label class="wk-check"><input v-model="policy.projectScope" type="radio" value="all" /> Mọi dự án</label>
        <label class="wk-check"><input v-model="policy.projectScope" type="radio" value="list" /> Chỉ các dự án được chọn</label>
      </div>
      <template v-if="policy.projectScope === 'list'">
        <input v-if="projects.length > 6" v-model="q" class="ad-input" type="search" placeholder="Tìm dự án…" aria-label="Tìm dự án" />
        <div class="pe-projects">
          <label v-for="p in shownProjects" :key="p.id" class="wk-check">
            <input type="checkbox" :checked="selected.has(p.id)" @change="toggleProject(p.id)" />
            {{ p.name }}<span v-if="p.member" class="ad-pill">thành viên</span>
          </label>
          <p v-if="!projects.length" class="wk-muted wk-small">Chưa có dự án nào.</p>
        </div>
        <p class="wk-small" :class="policy.projectIds.length ? 'wk-muted' : 'wk-error-line'">Đã chọn {{ policy.projectIds.length }} dự án.</p>
      </template>
    </fieldset>

    <fieldset class="pe-block" :disabled="!policy.aiEnabled">
      <legend>Giới hạn theo kỳ <span class="wk-muted wk-small">(để trống = không giới hạn; ngày/tuần/tháng theo giờ Việt Nam, tuần bắt đầu thứ Hai)</span></legend>
      <div class="pe-grid-wrap">
        <table class="pe-grid">
          <thead>
            <tr><th></th><th v-for="m in METRICS" :key="m">{{ METRIC_LABELS[m] }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in PERIODS" :key="p">
              <th scope="row">{{ PERIOD_LABELS[p] }}</th>
              <td v-for="m in METRICS" :key="m">
                <input
                  class="ad-input"
                  type="number"
                  min="0"
                  :step="m === 'cost_usd' ? '0.01' : '1'"
                  v-model="draft[p][m]"
                  :aria-label="`${METRIC_LABELS[m]} ${PERIOD_LABELS[p].toLowerCase()}`"
                  placeholder="∞"
                />
                <small v-if="used" :class="{ over: over(p, m) }">đã dùng {{ fmtUsed(m, usedOf(p, m)) }}</small>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!compact" class="wk-small wk-muted">
        "Task giao cho AI" đếm số lượt chạy AI làm task (Cổng 4). Khi chạm trần, lệnh gọi AI mới bị chặn tới kỳ sau. Các giới
        hạn này cộng thêm với hạn mức tháng của nhóm tài nguyên (trang AI và API key).
      </p>
    </fieldset>

    <label v-if="!compact" class="pe-note">
      <span class="wk-small wk-muted">Ghi chú (chỉ quản trị viên thấy)</span>
      <input v-model="policy.note" class="ad-input" type="text" maxlength="500" placeholder="Ví dụ: thực tập sinh, chỉ dùng cho dự án Thư viện" />
    </label>
  </div>
</template>

<style scoped>
.pe { display: flex; flex-direction: column; gap: 14px; }
.pe-switch { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
.pe-switch input { margin-top: 4px; }
.pe-switch small { display: block; color: var(--muted); font-size: 12px; }
.pe-block { border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin: 0; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
.pe-block:disabled { opacity: 0.5; }
.pe-block legend { padding: 0 6px; font-weight: 500; font-size: 13.5px; }
.pe-projects { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 4px 12px; max-height: 220px; overflow: auto; }
.pe-projects .wk-check { color: var(--text); }
.pe-grid-wrap { overflow-x: auto; }
.pe-grid { border-collapse: collapse; width: 100%; min-width: 560px; }
.pe-grid th { font-weight: 500; font-size: 12px; color: var(--muted); text-align: left; padding: 4px 6px; }
.pe-grid th[scope='row'] { color: var(--text); white-space: nowrap; }
.pe-grid td { padding: 4px 6px; vertical-align: top; }
.pe-grid input { width: 100%; min-width: 90px; }
.pe-grid small { display: block; font-size: 11px; color: var(--muted); margin-top: 2px; }
.pe-grid small.over { color: var(--danger); font-weight: 500; }
.pe-note { display: flex; flex-direction: column; gap: 4px; }
</style>
