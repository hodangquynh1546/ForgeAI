<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { socket } from '@/utils/socket'
import { appConfirm } from '@/utils/dialog'
import { useToast } from 'vue-toastification'

/**
 * Bình luận của một use case / test case (theo lineage nên đi theo mục qua các phiên bản). Gõ @ để nhắc tên thành
 * viên dự án: người được nhắc nhận thông báo (và email nếu đang offline, tuỳ cài đặt của họ).
 * API: backend features/comment. Realtime: sự kiện `comment:changed` trong phòng dự án.
 */
const props = defineProps({
  projectId: { type: String, required: true },
  entity: { type: String, required: true }, // 'usecase' | 'testcase'
  item: { type: Object, default: null },
})
const toast = useToast()
const lineage = computed(() => String(props.item?.lineage_id || props.item?._id || ''))
const targetName = computed(() => props.item?.name || props.item?.title || props.item?.test_case_id || '')

const rows = ref(null)
const failure = ref('')
const draft = ref('')
const sending = ref(false)
const editing = ref(null) // { id, body }
const members = ref([])
const picked = ref(new Map()) // tên đã chèn → id
const box = ref(null)
const menu = ref({ open: false, query: '', start: 0, index: 0 })

async function load() {
  if (!lineage.value || !props.projectId) return
  failure.value = ''
  try {
    const { data } = await axiosClient.get(`/api/comments/projects/${props.projectId}/${props.entity}/${lineage.value}`)
    rows.value = data.data
  } catch (e) {
    failure.value = e?.response?.data?.message || 'Không tải được bình luận'
    rows.value = []
  }
}
let membersOf = ''
async function loadMembers() {
  if (membersOf === props.projectId || !props.projectId) return
  membersOf = props.projectId
  try {
    const { data } = await axiosClient.get(`/api/comments/projects/${props.projectId}/members`)
    members.value = data.data.filter((m) => !m.me)
  } catch {
    members.value = []
  }
}
watch(() => [props.projectId, lineage.value], () => { rows.value = null; draft.value = ''; picked.value = new Map(); load(); loadMembers() }, { immediate: true })

const onChanged = (e) => { if (e?.entity === props.entity && e?.lineageId === lineage.value) load() }
socket.on('comment:changed', onChanged)
onBeforeUnmount(() => socket.off('comment:changed', onChanged))

// ------------------------------------------------------------------ @nhắc tên
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase()
const suggestions = computed(() => {
  const q = fold(menu.value.query)
  return members.value.filter((m) => !q || fold(m.name).includes(q) || fold(m.email).includes(q)).slice(0, 6)
})
function onInput() {
  const el = box.value
  const upto = draft.value.slice(0, el.selectionStart)
  const m = /(^|\s)@([^\s@]{0,30})$/.exec(upto)
  if (m) {
    loadMembers()
    menu.value = { open: true, query: m[2], start: upto.length - m[2].length - 1, index: 0 }
  } else menu.value.open = false
}
function choose(m) {
  const el = box.value
  const end = el.selectionStart
  const before = draft.value.slice(0, menu.value.start)
  const after = draft.value.slice(end)
  const tag = `@${m.name} `
  draft.value = before + tag + after
  const next = new Map(picked.value)
  next.set(m.name, m.id)
  picked.value = next
  menu.value.open = false
  nextTick(() => { el.focus(); el.selectionStart = el.selectionEnd = before.length + tag.length })
}
function onKey(e) {
  if (menu.value.open && suggestions.value.length) {
    if (e.key === 'ArrowDown') { e.preventDefault(); menu.value.index = (menu.value.index + 1) % suggestions.value.length; return }
    if (e.key === 'ArrowUp') { e.preventDefault(); menu.value.index = (menu.value.index - 1 + suggestions.value.length) % suggestions.value.length; return }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(suggestions.value[menu.value.index]); return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); menu.value.open = false; return }
  }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send() }
}

async function send() {
  const body = draft.value.trim()
  if (!body || sending.value) return
  const mentions = [...picked.value.entries()].filter(([name]) => body.includes(`@${name}`)).map(([, id]) => id)
  sending.value = true
  try {
    const { data } = await axiosClient.post(`/api/comments/projects/${props.projectId}/${props.entity}/${lineage.value}`, {
      body, mentions, targetId: props.item?._id, targetName: targetName.value,
    })
    rows.value = [...(rows.value || []), data.data]
    draft.value = ''
    picked.value = new Map()
    if (mentions.length) toast.success(`Đã gửi và báo cho ${mentions.length} người được nhắc`)
  } catch (e) {
    toast.error(e?.response?.data?.message || 'Không gửi được bình luận')
  } finally {
    sending.value = false
  }
}
async function saveEdit() {
  const { id, body } = editing.value
  try {
    const { data } = await axiosClient.patch(`/api/comments/${id}`, { body })
    rows.value = rows.value.map((c) => (c.id === id ? data.data : c))
    editing.value = null
  } catch (e) {
    toast.error(e?.response?.data?.message || 'Không sửa được bình luận')
  }
}
async function remove(c) {
  if (!(await appConfirm('Xoá bình luận này?'))) return
  try {
    await axiosClient.delete(`/api/comments/${c.id}`)
    rows.value = rows.value.filter((x) => x.id !== c.id)
  } catch (e) {
    toast.error(e?.response?.data?.message || 'Không xoá được bình luận')
  }
}

// nội dung người dùng: thoát HTML rồi tô đậm các @tên
const esc = (s) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch])
const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// tên thành viên (dài trước) để tô đúng cả tên nhiều chữ; còn lại chỉ tô một từ sau @
const mentionRe = computed(() => {
  const names = [...members.value.map((m) => m.name), ...(rows.value || []).map((c) => c.author.name)]
    .filter(Boolean).sort((a, b) => b.length - a.length).map((n) => reEsc(esc(n)))
  return new RegExp(`(^|\\s)(@(?:${[...names, '[^\\s@<]{1,40}'].join('|')}))`, 'g')
})
const render = (body) => esc(body).replace(mentionRe.value, (_m, sp, tag) => `${sp}<b class="sc-at">${tag}</b>`)
const when = (d) => new Date(d).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
const initial = (n) => String(n || '?').trim().charAt(0).toUpperCase()
</script>

<template>
  <section class="sc" aria-label="Bình luận">
    <h5 class="sc-head">
      <span class="material-symbols-outlined" aria-hidden="true">forum</span>
      Bình luận <span v-if="rows?.length" class="sc-count">{{ rows.length }}</span>
    </h5>
    <p v-if="rows === null" class="sc-muted">Đang tải…</p>
    <p v-else-if="failure" class="sc-muted">{{ failure }}</p>
    <p v-else-if="!rows.length" class="sc-muted">Chưa có bình luận. Gõ @ để nhắc tên thành viên dự án.</p>
    <ul v-else class="sc-list">
      <li v-for="c in rows" :key="c.id" class="sc-item">
        <span class="sc-av" aria-hidden="true">
          <img v-if="c.author.avatar" :src="c.author.avatar" alt="" />
          <template v-else>{{ initial(c.author.name) }}</template>
        </span>
        <div class="sc-main">
          <div class="sc-meta">
            <b data-no-i18n>{{ c.author.name }}</b>
            <span>{{ when(c.at) }}<template v-if="c.editedAt"> · đã sửa</template></span>
            <span class="sc-acts">
              <button v-if="c.canEdit && editing?.id !== c.id" type="button" title="Sửa" aria-label="Sửa bình luận" @click="editing = { id: c.id, body: c.body }">
                <span class="material-symbols-outlined">edit</span>
              </button>
              <button v-if="c.canDelete" type="button" title="Xoá" aria-label="Xoá bình luận" @click="remove(c)">
                <span class="material-symbols-outlined">delete</span>
              </button>
            </span>
          </div>
          <div v-if="editing?.id === c.id" class="sc-edit">
            <textarea v-model="editing.body" rows="2" maxlength="2000" aria-label="Sửa bình luận"></textarea>
            <div class="sc-row">
              <button type="button" class="sc-btn" @click="editing = null">Huỷ</button>
              <button type="button" class="sc-btn primary" :disabled="!editing.body.trim()" @click="saveEdit">Lưu</button>
            </div>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html -- đã thoát HTML trong render() -->
          <p v-else class="sc-body" data-no-i18n v-html="render(c.body)"></p>
        </div>
      </li>
    </ul>
    <div class="sc-compose">
      <textarea
        ref="box"
        v-model="draft"
        rows="2"
        maxlength="2000"
        placeholder="Viết bình luận… (@ để nhắc tên, Ctrl+Enter để gửi)"
        aria-label="Viết bình luận"
        @input="onInput"
        @keydown="onKey"
        @blur="menu.open = false"
      ></textarea>
      <ul v-if="menu.open && suggestions.length" class="sc-menu" role="listbox">
        <li
          v-for="(m, i) in suggestions"
          :key="m.id"
          role="option"
          :aria-selected="i === menu.index"
          :class="{ on: i === menu.index }"
          @mousedown.prevent="choose(m)"
        >
          <b data-no-i18n>{{ m.name }}</b><small data-no-i18n>{{ m.email }}</small>
        </li>
      </ul>
      <div class="sc-row">
        <button type="button" class="sc-btn primary" :disabled="!draft.trim() || sending" @click="send">
          <span class="material-symbols-outlined">send</span> Gửi
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.sc { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border); }
.sc-head { display: flex; align-items: center; gap: 6px; margin: 0 0 10px; font-size: 13px; font-weight: 600; color: var(--text); }
.sc-head .material-symbols-outlined { font-size: 18px; color: var(--muted); }
.sc-count { padding: 0 7px; border-radius: 999px; background: var(--sunken); color: var(--muted); font-size: 11.5px; font-weight: 500; }
.sc-muted { margin: 0 0 10px; color: var(--muted); font-size: 13px; }
.sc-list { list-style: none; margin: 0 0 10px; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.sc-item { display: flex; gap: 10px; }
.sc-av { flex: none; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center; overflow: hidden; background: var(--sunken); color: var(--muted); font-size: 12px; font-weight: 600; }
.sc-av img { width: 100%; height: 100%; object-fit: cover; }
.sc-main { flex: 1; min-width: 0; }
.sc-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); }
.sc-meta b { color: var(--text); font-size: 13px; }
.sc-acts { margin-left: auto; display: flex; gap: 2px; opacity: 0; transition: opacity 0.15s; }
.sc-item:hover .sc-acts, .sc-acts:focus-within { opacity: 1; }
.sc-acts button { border: 0; background: none; color: var(--muted); cursor: pointer; padding: 2px; display: grid; border-radius: 6px; }
.sc-acts button:hover { color: var(--text); background: var(--sunken); }
.sc-acts .material-symbols-outlined { font-size: 16px; }
.sc-body { margin: 2px 0 0; font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text); }
.sc-body :deep(.sc-at) { color: var(--accent, var(--text)); font-weight: 600; }
.sc-compose { position: relative; }
.sc textarea { width: 100%; box-sizing: border-box; resize: vertical; min-height: 54px; padding: 7px 10px; font: inherit; font-size: 13px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); color: var(--text); }
.sc textarea:focus { outline: none; border-color: var(--text); }
.sc-row { display: flex; justify-content: flex-end; gap: 6px; margin-top: 6px; }
.sc-btn { display: inline-flex; align-items: center; gap: 4px; padding: 5px 12px; font-size: 12.5px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
.sc-btn.primary { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.sc-btn:disabled { opacity: 0.5; cursor: default; }
.sc-btn .material-symbols-outlined { font-size: 15px; }
.sc-menu { position: absolute; left: 0; bottom: calc(100% - 4px); z-index: 20; min-width: 240px; max-width: 100%; list-style: none; margin: 0; padding: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.12); }
.sc-menu li { display: flex; flex-direction: column; padding: 6px 9px; border-radius: 7px; cursor: pointer; }
.sc-menu li.on, .sc-menu li:hover { background: var(--sunken); }
.sc-menu b { font-size: 13px; color: var(--text); }
.sc-menu small { font-size: 11.5px; color: var(--muted); }
</style>
