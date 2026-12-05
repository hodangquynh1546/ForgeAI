<script setup>
/**
 * Độ phủ use case của phiên bản đang xem (ma trận truy vết): mỗi use case có bao nhiêu test case, kết quả chạy,
 * bảng CSDL mà test case chạm tới và công việc tương ứng bên phân hệ Công việc.
 * Test case trỏ tới use case bằng `source_requirement_ids`, có thể là `_id` của use case hoặc `lineage_id`
 * (mã ổn định qua các phiên bản), nên khớp theo cả hai.
 */
import { computed, ref } from 'vue'

const props = defineProps({
  projectId: { type: String, required: true },
  usecases: { type: Array, default: () => [] },
  testcases: { type: Array, default: () => [] },
})
const emit = defineEmits(['generate', 'filter', 'close'])

const ucKeys = (uc) => [uc._id, uc.id, uc.lineage_id].filter(Boolean).map(String)
const STATUS_TEXT = { TO_DO: 'Cần làm', IN_PROGRESS: 'Đang làm', CODE_REVIEW: 'Review code', TESTING: 'Đang test', DONE: 'Xong' }

const matrix = computed(() => {
  const owner = new Map()
  props.usecases.forEach((uc, i) => ucKeys(uc).forEach((k) => owner.set(k, i)))
  const rows = props.usecases.map((uc, i) => ({ uc, index: i + 1, cases: [], passed: 0, failed: 0, notRun: 0, tables: new Set() }))
  let orphans = 0
  for (const tc of props.testcases) {
    const hits = new Set((tc.source_requirement_ids ?? []).map((id) => owner.get(String(id))).filter((x) => x !== undefined))
    if (!hits.size) orphans++
    for (const i of hits) {
      const r = rows[i]
      r.cases.push(tc)
      if (tc.status === 'passed') r.passed++
      else if (tc.status === 'failed' || tc.status === 'blocked') r.failed++
      else r.notRun++
      for (const t of tc.database_tables ?? []) r.tables.add(t)
    }
  }
  const covered = rows.filter((r) => r.cases.length).length
  return {
    rows,
    orphans,
    covered,
    uncovered: rows.length - covered,
    allPassed: rows.filter((r) => r.cases.length && r.passed === r.cases.length).length,
    percent: rows.length ? Math.round((covered / rows.length) * 100) : 0,
  }
})

const onlyUncovered = ref(false)
const visibleRows = computed(() => (onlyUncovered.value ? matrix.value.rows.filter((r) => !r.cases.length) : matrix.value.rows))
const share = (r, n) => (r.cases.length ? `${(n / r.cases.length) * 100}%` : '0%')
const workLink = (impl) => (impl?.issue_id && !impl.deleted ? `/project/${props.projectId}/work/issues/${impl.issue_id}` : null)

function exportCsv() {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = ['STT', 'Use case', 'Số test case', 'Đạt', 'Thất bại/bị chặn', 'Chưa chạy', 'Bảng CSDL', 'Công việc', 'Trạng thái công việc', 'Test case']
  const lines = matrix.value.rows.map((r) => [
    r.index, r.uc.name, r.cases.length, r.passed, r.failed, r.notRun, [...r.tables].join(', '),
    r.uc.implementation?.issue_key ?? '', STATUS_TEXT[r.uc.implementation?.status] ?? '', r.cases.map((t) => t.title).join(' | '),
  ])
  // BOM để Excel đọc đúng tiếng Việt
  const csv = '﻿' + [head, ...lines].map((l) => l.map(esc).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: 'do-phu-use-case.csv' })
  a.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <section class="cov" aria-labelledby="cov-title">
    <header class="cov-head">
      <div>
        <h3 id="cov-title">Độ phủ use case</h3>
        <p class="cov-sub">
          {{ matrix.covered }}/{{ matrix.rows.length }} use case đã có test case ({{ matrix.percent }}%),
          {{ matrix.allPassed }} use case đạt toàn bộ.
          <template v-if="matrix.orphans"> {{ matrix.orphans }} test case chưa gắn với use case nào.</template>
        </p>
      </div>
      <div class="cov-actions">
        <label class="cov-check"><input v-model="onlyUncovered" type="checkbox" /> Chỉ use case chưa có test case ({{ matrix.uncovered }})</label>
        <button type="button" class="cov-btn" :disabled="!matrix.rows.length" @click="exportCsv">
          <span class="material-symbols-outlined">download</span> Xuất CSV
        </button>
        <button type="button" class="cov-icon" aria-label="Đóng bảng độ phủ" title="Đóng" @click="emit('close')">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
    </header>

    <div class="cov-bar" role="img" :aria-label="`Đã phủ ${matrix.percent}% use case`">
      <span :style="{ width: `${matrix.percent}%` }"></span>
    </div>

    <p v-if="!matrix.rows.length" class="cov-empty">Phiên bản này chưa có use case.</p>
    <p v-else-if="!visibleRows.length" class="cov-empty">Mọi use case đều đã có test case.</p>
    <div v-else class="cov-scroll">
      <table class="cov-table">
        <thead>
          <tr>
            <th>Use case</th>
            <th class="num">Test case</th>
            <th>Kết quả</th>
            <th>Bảng CSDL</th>
            <th>Công việc</th>
            <th class="act"><span class="sr-only">Thao tác</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in visibleRows" :key="r.uc._id" :class="{ gap: !r.cases.length }">
            <td class="uc">
              <span class="idx">{{ r.index }}</span>
              <span class="name">{{ r.uc.name }}</span>
            </td>
            <td class="num">
              <span v-if="r.cases.length">{{ r.cases.length }}</span>
              <span v-else class="none">Chưa có</span>
            </td>
            <td class="res">
              <template v-if="r.cases.length">
                <div class="mini" :title="`Đạt ${r.passed} · Thất bại/bị chặn ${r.failed} · Chưa chạy ${r.notRun}`">
                  <span class="ok" :style="{ width: share(r, r.passed) }"></span>
                  <span class="bad" :style="{ width: share(r, r.failed) }"></span>
                </div>
                <small>{{ r.passed }} đạt<template v-if="r.failed"> · {{ r.failed }} lỗi</template><template v-if="r.notRun"> · {{ r.notRun }} chưa chạy</template></small>
              </template>
              <span v-else class="muted">–</span>
            </td>
            <td class="tables">
              <span v-for="t in [...r.tables].slice(0, 4)" :key="t" class="tag">{{ t }}</span>
              <span v-if="r.tables.size > 4" class="muted">+{{ r.tables.size - 4 }}</span>
              <span v-if="!r.tables.size" class="muted">–</span>
            </td>
            <td class="work">
              <router-link v-if="workLink(r.uc.implementation)" :to="workLink(r.uc.implementation)">{{ r.uc.implementation.issue_key }}</router-link>
              <span v-else-if="r.uc.implementation?.issue_key">{{ r.uc.implementation.issue_key }}</span>
              <span v-else class="muted">–</span>
              <small v-if="STATUS_TEXT[r.uc.implementation?.status]" class="muted"> {{ STATUS_TEXT[r.uc.implementation.status] }}</small>
            </td>
            <td class="act">
              <button v-if="!r.cases.length" type="button" class="cov-btn primary" @click="emit('generate', String(r.uc._id))">
                <span class="material-symbols-outlined">auto_awesome</span> Sinh test case
              </button>
              <button v-else type="button" class="cov-btn" @click="emit('filter', r.uc)">Xem {{ r.cases.length }}</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.cov { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px 18px; margin-bottom: 16px; }
.cov-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.cov-head h3 { margin: 0; font-size: 15px; font-weight: 650; }
.cov-sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
.cov-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cov-check { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer; }
.cov-btn { display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 12px; border: 1px solid var(--border-strong); border-radius: 999px; background: var(--surface); color: var(--text); font: inherit; font-size: 12.5px; cursor: pointer; white-space: nowrap; }
.cov-btn:hover:not(:disabled) { background: var(--sunken); }
.cov-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.cov-btn.primary { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.cov-btn .material-symbols-outlined { font-size: 16px; }
.cov-icon { display: inline-grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 50%; background: transparent; color: var(--muted); cursor: pointer; }
.cov-icon:hover { background: var(--sunken); color: var(--text); }
.cov-bar { height: 6px; border-radius: 999px; background: var(--sunken); overflow: hidden; margin: 12px 0; }
.cov-bar span { display: block; height: 100%; background: var(--success); border-radius: 999px; }
.cov-empty { margin: 8px 0 0; font-size: 13px; color: var(--muted); }
.cov-scroll { overflow-x: auto; }
.cov-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.cov-table th { text-align: left; font-size: 11.5px; font-weight: 600; color: var(--muted); padding: 6px 10px; border-bottom: 1px solid var(--border); white-space: nowrap; }
.cov-table td { padding: 8px 10px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.cov-table tr.gap td { background: color-mix(in srgb, var(--warning) 7%, transparent); }
.num { text-align: right; width: 1%; white-space: nowrap; }
.act { text-align: right; width: 1%; white-space: nowrap; }
.uc { min-width: 200px; }
.idx { display: inline-block; min-width: 22px; color: var(--muted); font-variant-numeric: tabular-nums; }
.none { color: var(--warning); font-weight: 600; }
.res { min-width: 150px; }
.res small { color: var(--muted); font-size: 12px; }
.mini { display: flex; height: 6px; width: 120px; border-radius: 999px; background: var(--border); overflow: hidden; gap: 2px; margin-bottom: 4px; }
.mini .ok { background: var(--success); }
.mini .bad { background: var(--danger); }
.tables { max-width: 260px; }
.tag { display: inline-block; margin: 1px 4px 1px 0; padding: 1px 6px; border-radius: 6px; background: var(--sunken); font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.work a { font-weight: 600; }
.muted { color: var(--muted); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
</style>
