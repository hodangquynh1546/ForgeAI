<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMyProjects, getSharedProjects, getProjectDetail, getDatabasesByVersion, usecaseApi } from '@/api/project'
import { getTestCasesByProject } from '@/api/testcase'
import { getSelectedVersion } from '@/utils/versionSync'
import { isAdmin } from '@/utils/authGuard'
import { setPreference } from '@/utils/preferences'

/**
 * Bảng lệnh nhanh: Ctrl+K (⌘K trên Mac) ở mọi trang sau đăng nhập. Gõ để tìm dự án, chuyển tab trong dự án,
 * mở trang (thông báo, workspace, quản trị…) hoặc đổi giao diện. Tìm không cần dấu: "csdl", "test", "nhat ky".
 * Trong một dự án còn tìm được từng use case / test case của phiên bản đang xem (mở thẳng chi tiết qua `?open=<id>`).
 * ↑/↓ chọn, Enter mở, Esc đóng.
 */
const router = useRouter()
const route = useRoute()
const open = ref(false)
const q = ref('')
const active = ref(0)
const input = ref(null)
const list = ref(null)
const projects = ref([])
let loadedAt = 0

const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()

async function loadProjects() {
  if (Date.now() - loadedAt < 60_000) return
  loadedAt = Date.now()
  const pick = (r) => { const d = r?.data?.data ?? r?.data; return Array.isArray(d) ? d : d?.projects ?? d?.items ?? [] }
  const [mine, shared] = await Promise.allSettled([getMyProjects(), getSharedProjects()])
  const seen = new Set()
  projects.value = [...(mine.value ? pick(mine.value) : []), ...(shared.value ? pick(shared.value) : [])]
    .filter((p) => p?._id && !seen.has(p._id) && seen.add(p._id))
}

const pid = computed(() => (route.path.match(/^\/project\/([^/]+)/) || [])[1] || null)
// Use case + test case của dự án đang mở (phiên bản đang chọn), nhớ 60 giây theo dự án + phiên bản.
const specs = ref({ key: '', at: 0, ucs: [], tcs: [], tables: [] })
async function loadSpecs() {
  const id = pid.value
  if (!id) return
  let vid = getSelectedVersion(id)
  if (!vid) {
    const { data } = await getProjectDetail(id)
    const d = data?.data ?? data
    vid = d?.current_version?._id || d?.project?.current_version?._id || d?.project?.current_version
  }
  if (!vid) return
  const key = `${id}:${vid}`
  if (specs.value.key === key && Date.now() - specs.value.at < 60_000) return
  const list = (r) => { const d = r?.data?.data ?? r?.data; return Array.isArray(d) ? d : d?.usecases ?? d?.testcases ?? d?.items ?? [] }
  const [uc, tc, db] = await Promise.allSettled([usecaseApi.getUsecases(vid), getTestCasesByProject(id, { versionId: vid }), getDatabasesByVersion(vid)])
  if (pid.value !== id) return
  const dbs = db.value ? list(db.value) : []
  specs.value = { key, at: Date.now(), ucs: uc.value ? list(uc.value) : [], tcs: tc.value ? list(tc.value) : [], tables: dbs.flatMap((d) => d?.tables ?? []) }
}
const TABS = [
  ['Use case', 'list_alt', 'editor', 'uc dac ta'], ['Test case', 'play_arrow', 'testcases', 'tc kiem thu'], ['Cơ sở dữ liệu', 'storage', 'database', 'csdl db database bang'],
  ['UML', 'account_tree', 'uml', 'so do diagram'], ['Trợ lý AI', 'smart_toy', 'ai-copilot', 'chat copilot'], ['Nhật ký', 'output', 'output', 'log lich su'],
  ['Công việc · Tổng quan', 'view_kanban', 'work'], ['Công việc · Backlog', 'format_list_bulleted', 'work/backlog'],
  ['Công việc · Board', 'view_week', 'work/board'], ['Công việc · Sprint', 'directions_run', 'work/sprints'],
  ['Công việc · Tài liệu', 'description', 'work/documents'], ['Công việc · Cuộc họp', 'groups', 'work/meetings'],
  ['Công việc · Lịch', 'calendar_month', 'work/calendar'], ['Công việc · Báo cáo', 'monitoring', 'work/reports'],
]

const items = computed(() => {
  const out = []
  if (pid.value) for (const [label, icon, path, kw] of TABS) out.push({ group: 'Dự án đang mở', label, icon, kw, run: () => router.push(`/project/${pid.value}/${path}`) })
  if (pid.value && specs.value.key.startsWith(pid.value + ':')) {
    for (const u of specs.value.ucs) {
      if (!u?._id) continue
      out.push({ group: 'Use case', label: u.name || 'Use case chưa đặt tên', hint: [u.actor?.name ?? (typeof u.actor === 'string' ? u.actor : ''), u.goal].filter(Boolean).join(' · '), icon: 'list_alt', kw: `uc ${u.goal ?? ''}`, deep: true, run: () => router.push({ path: `/project/${pid.value}/editor`, query: { open: u._id } }) })
    }
    for (const t of specs.value.tcs) {
      if (!t?._id) continue
      out.push({ group: 'Test case', label: t.title || 'Test case chưa đặt tên', icon: 'play_arrow', kw: 'tc', deep: true, run: () => router.push({ path: `/project/${pid.value}/testcases`, query: { open: t._id } }) })
    }
  }
  if (pid.value && specs.value.key.startsWith(pid.value + ':')) {
    // bảng CSDL: tìm theo tên bảng hoặc tên cột (cột khớp hiện ở dòng phụ)
    for (const t of specs.value.tables) {
      if (!t?.name) continue
      const cols = (t.columns ?? []).map((c) => c?.name).filter(Boolean)
      out.push({ group: 'Bảng CSDL', label: t.name, hint: cols.slice(0, 8).join(', ') + (cols.length > 8 ? '…' : ''), icon: 'table', kw: `bang table csdl db ${cols.join(' ')}`, deep: true, run: () => router.push({ path: `/project/${pid.value}/database`, query: { table: t.name } }) })
    }
  }
  for (const p of projects.value) out.push({ group: 'Dự án', label: p.name, hint: p.description, icon: 'folder', run: () => router.push(`/project/${p._id}/editor`) })
  out.push(
    { group: 'Đi tới', label: 'Tạo dự án mới', icon: 'add', kw: 'new project them', run: () => router.push({ path: '/dashboard', query: { new: '1' } }) },
    { group: 'Đi tới', label: 'Danh sách dự án', icon: 'home', run: () => router.push('/dashboard') },
    { group: 'Đi tới', label: 'Thông báo', icon: 'notifications', run: () => router.push('/notifications') },
    { group: 'Đi tới', label: 'Workspace và team', icon: 'corporate_fare', run: () => router.push('/org') },
    { group: 'Đi tới', label: 'Kết nối Claude', icon: 'hub', run: () => router.push('/connect-claude') },
    { group: 'Trợ giúp', label: 'Hỏi trợ lý hướng dẫn', icon: 'smart_toy', kw: 'help tro giup huong dan bot hoi', run: () => window.dispatchEvent(new CustomEvent('forge:support', { detail: { tab: 'bot' } })) },
    { group: 'Trợ giúp', label: 'Nhắn quản trị viên', icon: 'support_agent', kw: 'admin lien he ho tro bao loi', run: () => window.dispatchEvent(new CustomEvent('forge:support', { detail: { tab: 'admin' } })) },
    { group: 'Trợ giúp', label: 'Trang Trợ giúp', icon: 'help', kw: 'help huong dan tai lieu', run: () => router.push('/help') },
  )
  if (isAdmin()) out.push({ group: 'Đi tới', label: 'Trang quản trị', icon: 'admin_panel_settings', run: () => router.push('/admin') })
  out.push(
    { group: 'Giao diện', label: 'Giao diện sáng', icon: 'light_mode', run: () => setPreference({ theme: 'light' }) },
    { group: 'Giao diện', label: 'Giao diện tối', icon: 'dark_mode', run: () => setPreference({ theme: 'dark' }) },
    { group: 'Giao diện', label: 'Giao diện theo hệ thống', icon: 'contrast', run: () => setPreference({ theme: 'system' }) },
  )
  return out
})

const results = computed(() => {
  const terms = fold(q.value).split(/\s+/).filter(Boolean)
  const hit = terms.length ? items.value.filter((it) => { const h = fold(`${it.label} ${it.group} ${it.kw ?? ''}`); return terms.every((t) => h.includes(t)) }) : items.value
  // chưa gõ gì: mỗi nhóm tối đa 8 mục cho gọn
  // mỗi nhóm tối đa 8 mục (chưa gõ: use case / test case ẩn hẳn để danh sách gọn), tổng tối đa 60
  const per = {}
  const cap = terms.length ? 8 : 6
  return hit.filter((it) => (terms.length || !it.deep) && (per[it.group] = (per[it.group] || 0) + 1) <= cap).slice(0, 60)
})
watch(q, () => { active.value = 0 })

function show() {
  open.value = true; q.value = ''; active.value = 0
  loadProjects().catch(() => undefined)
  loadSpecs().catch(() => undefined)
  nextTick(() => input.value?.focus())
}
function hide() { open.value = false }
const openShortcuts = () => window.dispatchEvent(new Event('forge:shortcuts'))
function run(it) { if (!it) return; hide(); it.run() }
function move(d) {
  const n = results.value.length; if (!n) return
  active.value = (active.value + d + n) % n
  nextTick(() => list.value?.querySelector('.cp-item.active')?.scrollIntoView({ block: 'nearest' }))
}
function onKey(e) {
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') {
    if (!localStorage.getItem('accessToken')) return
    e.preventDefault(); open.value ? hide() : show()
  }
}
onMounted(() => { window.addEventListener('keydown', onKey); window.addEventListener('forge:command-palette', show) })
onBeforeUnmount(() => { window.removeEventListener('keydown', onKey); window.removeEventListener('forge:command-palette', show) })
watch(() => route.fullPath, hide)
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="cp-overlay" @mousedown.self="hide">
      <div class="cp" role="dialog" aria-modal="true" aria-label="Bảng lệnh nhanh">
        <div class="cp-search">
          <span class="material-symbols-outlined">search</span>
          <input
            ref="input" v-model="q" type="text" :placeholder="pid ? 'Tìm use case, test case, trang hoặc lệnh…' : 'Tìm dự án, trang hoặc lệnh…'" aria-label="Tìm dự án, trang hoặc lệnh"
            @keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)" @keydown.enter.prevent="run(results[active])" @keydown.esc.prevent="hide"
          />
          <kbd>Esc</kbd>
        </div>
        <ul ref="list" class="cp-list" role="listbox">
          <template v-for="(it, i) in results" :key="it.group + it.label + i">
            <li v-if="i === 0 || results[i - 1].group !== it.group" class="cp-group" role="presentation">{{ it.group }}</li>
            <li class="cp-item" :class="{ active: i === active }" role="option" :aria-selected="i === active" @mousemove="active = i" @click="run(it)">
              <span class="material-symbols-outlined">{{ it.icon }}</span>
              <span class="cp-label">{{ it.label }}</span>
              <span v-if="it.hint" class="cp-hint" data-no-i18n>{{ it.hint }}</span>
            </li>
          </template>
          <li v-if="!results.length" class="cp-empty">Không có kết quả cho “{{ q }}”</li>
        </ul>
        <div class="cp-foot"><span><kbd>↑</kbd><kbd>↓</kbd> chọn</span><span><kbd>Enter</kbd> mở</span><span><kbd>{{ MAC ? '⌘' : 'Ctrl' }}</kbd>+<kbd>K</kbd> mở/đóng</span><button type="button" class="cp-more" @click="hide(); openShortcuts()"><kbd>?</kbd> mọi phím tắt</button></div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.cp-overlay { position: fixed; inset: 0; z-index: 3000; background: rgba(0, 0, 0, 0.35); display: flex; justify-content: center; align-items: flex-start; padding-top: 12vh; }
.cp { width: min(620px, calc(100vw - 32px)); background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.25); overflow: hidden; display: flex; flex-direction: column; max-height: 70vh; }
.cp-search { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--border); }
.cp-search .material-symbols-outlined { color: var(--muted); font-size: 20px; }
.cp-search input { flex: 1; border: 0 !important; outline: 0; background: transparent; font-size: 15px !important; color: var(--text); padding: 4px 0 !important; box-shadow: none !important; }
.cp-list { list-style: none; margin: 0; padding: 6px; overflow-y: auto; }
.cp-group { padding: 10px 10px 4px; font-size: 11.5px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.03em; }
.cp-item { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; cursor: pointer; min-width: 0; }
.cp-item.active { background: var(--sunken); }
.cp-item .material-symbols-outlined { font-size: 18px; color: var(--muted); flex: none; }
.cp-label { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: none; max-width: 60%; }
.cp-hint { font-size: 12.5px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.cp-empty { padding: 24px; text-align: center; color: var(--muted); font-size: 14px; }
.cp-more { margin-left: auto; border: 0; background: transparent; color: var(--muted); font: inherit; cursor: pointer; padding: 0; }
.cp-more:hover { color: var(--text); }
.cp-foot { display: flex; gap: 16px; padding: 8px 16px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); }
kbd { display: inline-block; min-width: 18px; padding: 1px 5px; margin: 0 2px; border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: 4px; font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: var(--bg); text-align: center; }
</style>
