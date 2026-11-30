<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { markdown } from '@codemirror/lang-markdown'
import { defaultKeymap } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next'
import * as Y from 'yjs'
import { wh } from '../../client'
import { errorMessage } from '../../errors'
import { useWork } from '../../context'
import { DOCUMENT_TYPE_LABELS, DOCUMENT_TYPES } from '../labels'
import { CollabSession } from './CollabSession'

/**
 * Nhiều người cùng sửa một tài liệu: CodeMirror gắn với Y.Text, con trỏ người khác kèm tên, danh sách người đang mở.
 * Tiêu đề/loại/thư mục lưu riêng; văn bản tự lưu vài giây sau mỗi thay đổi, vào lịch sử khi bấm hoặc khi đóng.
 */
const props = defineProps({ doc: { type: Object, required: true }, folders: { type: Array, default: () => [] } })
const emit = defineEmits(['done', 'reload'])
const { me } = useWork()

const COLORS = ['#2563eb', '#db2777', '#059669', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#65a30d']
const colorFor = (id) => COLORS[[...id].reduce((sum, c) => sum + c.charCodeAt(0), 0) % COLORS.length]
const STATUS = {
  connecting: 'Đang kết nối…',
  syncing: 'Đang đồng bộ…',
  ready: 'Đã kết nối: thay đổi được chia sẻ ngay',
  offline: 'Mất kết nối: thay đổi được giữ trên máy và đồng bộ khi nối lại',
  reset: 'Tài liệu vừa được thay thế, đang tải lại…',
  error: 'Không đồng bộ được',
}
const theme = EditorView.theme({
  '&': { backgroundColor: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-field)' },
  '&.cm-focused': { outline: '2px solid var(--ink)', outlineOffset: '0' },
  '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Consolas, monospace", fontSize: '13px', lineHeight: '1.65', minHeight: '420px', maxHeight: '70vh' },
  '.cm-content': { padding: '0.75rem 0.5rem', caretColor: 'var(--text)' },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'var(--ink-soft) !important' },
})

const host = ref(null)
const session = shallowRef(null)
const tick = ref(0) // phiên là đối tượng thường: đếm để giao diện vẽ lại khi trạng thái đổi
const bump = () => tick.value++
const generation = ref(0)
const note = ref('')
const message = ref(null)
const meta = reactive({ title: props.doc.title, type: props.doc.type, folderId: props.doc.folderId ?? '' })
let view = null
let undoManager = null

function destroyEditor() {
  view?.destroy()
  undoManager?.destroy()
  view = null
  undoManager = null
}
function buildEditor(s) {
  destroyEditor()
  if (!host.value) return
  undoManager = new Y.UndoManager(s.text)
  view = new EditorView({
    parent: host.value,
    state: EditorState.create({
      doc: s.text.toString(),
      extensions: [
        keymap.of([...yUndoManagerKeymap, ...defaultKeymap]),
        markdown(),
        EditorView.lineWrapping,
        yCollab(s.text, s.awareness, { undoManager }),
        EditorState.readOnly.of(!s.canEdit),
        EditorView.editable.of(s.canEdit),
        theme,
      ],
    }),
  })
}

function closeSession(s) {
  if (!s) return
  destroyEditor()
  s.detach()
  s.flush().catch(() => {}).finally(() => s.destroy())
}

// Một phiên cho mỗi "thế hệ"; khi tài liệu bị thay thế (khôi phục, lưu từ nơi khác) mở phiên mới từ bản tải lại.
watch(
  [me, generation],
  ([user]) => {
    closeSession(session.value)
    session.value = null
    if (!user) return
    const s = new CollabSession(props.doc.id, bump, () => {
      emit('reload')
      generation.value++
    })
    s.awareness.on('change', bump)
    session.value = s
    s.start({ id: user.id, name: user.fullName, color: colorFor(user.id) })
  },
  { immediate: true },
)
// Dựng trình soạn khi phiên đã có tài liệu (cả khi chỉ xem).
const ready = computed(() => (tick.value, session.value && session.value.status !== 'connecting'))
watch(ready, async (r) => {
  if (!r) return
  await nextTick()
  buildEditor(session.value)
})

const warn = (e) => session.value?.unsaved && e.preventDefault()
window.addEventListener('beforeunload', warn)
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warn)
  closeSession(session.value)
})

const status = computed(() => (tick.value, session.value?.status ?? 'connecting'))
const people = computed(() => {
  void tick.value
  const s = session.value
  const out = []
  if (!s) return out
  const seen = new Set()
  s.awareness.getStates().forEach((state, clientId) => {
    const u = state.user
    if (!u || seen.has(u.id)) return
    seen.add(u.id)
    out.push({ id: u.id, name: u.name, color: u.color, self: clientId === s.doc.clientID })
  })
  return out
})
const savedAt = computed(() => (tick.value, session.value?.savedAt))
const sessionError = computed(() => (tick.value, session.value?.error))
const canEdit = computed(() => (tick.value, !!session.value?.canEdit))

async function saveMeta() {
  message.value = null
  try {
    await wh(`/api/documents/${props.doc.id}/collab/meta`, { method: 'PUT', body: { title: meta.title, type: meta.type, folderId: meta.folderId || null } })
    emit('reload')
    message.value = { ok: true, text: 'Đã lưu thông tin.' }
  } catch (e) {
    message.value = { ok: false, text: errorMessage(e) }
  }
}
async function saveVersion() {
  if (!session.value) return
  message.value = null
  try {
    const result = await session.value.saveVersion(note.value.trim() || null)
    note.value = ''
    message.value = { ok: true, text: `Đã lưu vào lịch sử (phiên bản ${result.version}).` }
    emit('reload')
  } catch (e) {
    message.value = { ok: false, text: errorMessage(e) }
  }
}
async function finish() {
  try {
    await session.value?.flush()
  } catch (e) {
    message.value = { ok: false, text: errorMessage(e) }
    return
  }
  emit('done')
}
</script>

<template>
  <section class="wk-card wk-stack">
    <div class="wk-row">
      <label class="wk-field" style="flex: 2"><span>Tiêu đề</span><input v-model="meta.title" type="text" maxlength="200" /></label>
      <label class="wk-field">
        <span>Loại</span>
        <select v-model="meta.type"><option v-for="t in DOCUMENT_TYPES" :key="t" :value="t">{{ DOCUMENT_TYPE_LABELS[t] }}</option></select>
      </label>
      <label class="wk-field">
        <span>Thư mục</span>
        <select v-model="meta.folderId"><option value="">Chưa phân loại</option><option v-for="f in folders" :key="f.id" :value="f.id">{{ f.name }}</option></select>
      </label>
      <button type="button" class="wk-btn wk-btn-secondary" style="align-self: flex-end" :disabled="!meta.title.trim()" @click="saveMeta">Lưu thông tin</button>
    </div>
    <div class="wk-row wk-small" role="status">
      <span class="wk-chip" :class="{ 'wk-blocked': status === 'error' || status === 'offline' }">{{ STATUS[status] }}</span>
      <span v-if="session && !canEdit && status !== 'connecting'" class="wk-badge">Chỉ xem</span>
      <span v-for="p in people" :key="p.id" class="wk-chip" :style="{ border: `1px solid ${p.color}` }">
        <span :style="{ display: 'inline-block', width: '7px', height: '7px', borderRadius: '50%', background: p.color, marginRight: '4px' }" />{{ p.self ? `${p.name} (bạn)` : p.name }}
      </span>
    </div>
    <p v-if="sessionError" class="wk-error-line">{{ sessionError }}</p>
    <div ref="host" aria-label="Soạn thảo tài liệu" />
    <p class="wk-muted wk-small wk-prewrap">
      Viết bằng Markdown. Mọi người cùng sửa một lúc không ghi đè lên nhau; con trỏ của người khác hiện kèm tên.<template v-if="savedAt"> Đã lưu nháp lúc {{ savedAt.toLocaleTimeString('vi-VN') }}.</template>
    </p>
    <label class="wk-field"><span>Ghi chú cho phiên bản (không bắt buộc)</span><input v-model="note" type="text" maxlength="200" placeholder="Ví dụ: chốt yêu cầu đăng nhập" /></label>
    <span v-if="message" :class="message.ok ? 'wk-success' : 'wk-error-line'">{{ message.text }}</span>
    <div class="wk-row">
      <button type="button" class="wk-btn" :disabled="!canEdit" @click="saveVersion">Lưu vào lịch sử</button>
      <button type="button" class="wk-btn wk-btn-secondary" @click="finish">Xong</button>
    </div>
  </section>
</template>
