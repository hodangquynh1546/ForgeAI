<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { downloadWh, wh, whToken } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { onRealtime, sendRealtime } from '../realtime'
import WkAvatar from '../WkAvatar.vue'
import { typingLabel } from './typing'

/** Một cuộc trò chuyện (chép từ WorkHub pages/chat/MessagePane.tsx). */
const props = defineProps({ conversation: { type: Object, required: true }, online: { type: Boolean, default: null } })
const emit = defineEmits(['back', 'changed'])
const { me } = useWork()

const EMOJIS = ['👍', '❤️', '😄', '🎉', '🙏', '👀']
const PAGE = 40
const MAX_FILE_BYTES = 10 * 1024 * 1024
const MAX_TOTAL_BYTES = 30 * 1024 * 1024
const MAX_FILES = 10
const time = (iso) => new Date(iso).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
const dayLabel = (iso) => new Date(iso).toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
const formatSize = (b) => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`)

const id = computed(() => props.conversation.id)
const { data: members } = useResource(computed(() => `/api/chat/conversations/${id.value}/members`))
const byId = computed(() => new Map((members.value ?? []).map((m) => [m.id, m])))
const messages = ref(null)
const hasMore = ref(false)
const error = ref(null)
const typing = ref({}) // userId -> { name, until }
const receipts = ref({}) // userId -> lastReadAt
const scroller = ref(null)
let stick = true
let restore = null

const markRead = () => wh(`/api/chat/conversations/${id.value}/read`, { method: 'POST' }).then(() => emit('changed')).catch(() => {})
const loadReceipts = () =>
  wh(`/api/chat/conversations/${id.value}/receipts`).then((list) => (receipts.value = Object.fromEntries(list.map((r) => [r.userId, r.lastReadAt])))).catch(() => {})
async function loadLatest() {
  try {
    loadReceipts()
    const page = await wh(`/api/chat/conversations/${id.value}/messages?size=${PAGE}`)
    messages.value = page.items
    hasMore.value = page.hasMore
    stick = true
    markRead()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function loadOlder() {
  if (!messages.value?.length) return
  try {
    const page = await wh(`/api/chat/conversations/${id.value}/messages?size=${PAGE}&before=${encodeURIComponent(messages.value[0].createdAt)}`)
    restore = scroller.value ? scroller.value.scrollHeight : null
    stick = false
    messages.value = [...page.items, ...messages.value]
    hasMore.value = page.hasMore
  } catch (e) {
    error.value = errorMessage(e)
  }
}
// Giữ cuối danh sách khi có tin mới; khi nạp tin cũ phía trên thì giữ nguyên chỗ người đọc đang xem.
watch(messages, async () => {
  await nextTick()
  const el = scroller.value
  if (!el) return
  if (restore != null) {
    el.scrollTop = el.scrollHeight - restore
    restore = null
  } else if (stick) el.scrollTop = el.scrollHeight
})
const onScroll = (e) => {
  const el = e.currentTarget
  stick = el.scrollHeight - el.scrollTop - el.clientHeight < 80
}

let offs = []
let typingTimer = null
onMounted(() => {
  loadLatest()
  const mine = (f) => f.conversationId === id.value
  offs = [
    onRealtime('chat.message', (f) => {
      if (!mine(f)) return
      const m = f.message
      if (m.sender && typing.value[m.sender.id]) {
        const next = { ...typing.value }
        delete next[m.sender.id]
        typing.value = next
      }
      if (messages.value && !messages.value.some((x) => x.id === m.id)) messages.value = [...messages.value, m]
      if (m.sender?.id !== me.value?.id) markRead()
    }),
    onRealtime('chat.message.updated', (f) => mine(f) && messages.value && (messages.value = messages.value.map((m) => (m.id === f.message.id ? f.message : m)))),
    onRealtime('chat.message.deleted', (f) => {
      if (mine(f) && messages.value) messages.value = messages.value.map((m) => (m.id === f.messageId ? { ...m, deleted: true, body: null, reactions: [], mentions: [] } : m))
    }),
    onRealtime('chat.typing', (f) => {
      if (!mine(f) || f.userId === me.value?.id) return
      typing.value = { ...typing.value, [f.userId]: { name: String(f.name ?? ''), until: Date.now() + 4000 } }
    }),
    onRealtime('chat.seen', (f) => mine(f) && (receipts.value = { ...receipts.value, [f.userId]: String(f.at) })),
    onRealtime('reconnected', loadLatest),
  ]
  // "Đang nhập" hết sau 4 giây kể từ tín hiệu cuối.
  typingTimer = setInterval(() => {
    const now = Date.now()
    if (Object.values(typing.value).some((x) => x.until < now)) typing.value = Object.fromEntries(Object.entries(typing.value).filter(([, x]) => x.until >= now))
  }, 1000)
})
onBeforeUnmount(() => {
  offs.forEach((off) => off())
  clearInterval(typingTimer)
  imageUrls.forEach((u) => URL.revokeObjectURL(u))
})
const typingNames = computed(() => Object.values(typing.value).map((t) => t.name))

// Mỗi người đã đọc tới đâu thì hiện dưới tin cuối cùng của mình mà họ đã thấy.
const seenBy = computed(() => {
  const map = new Map()
  const mineList = (messages.value ?? []).filter((m) => m.sender?.id === me.value?.id && !m.deleted)
  for (const [readerId, readAt] of Object.entries(receipts.value)) {
    const reader = byId.value.get(readerId)
    if (!reader) continue
    const last = [...mineList].reverse().find((m) => new Date(m.createdAt).getTime() <= new Date(readAt).getTime())
    if (last) map.set(last.id, [...(map.get(last.id) ?? []), reader])
  }
  return map
})
// Dòng hiển thị: nhãn ngày + tin (tin liên tiếp cùng người trong 5 phút thì gọn lại).
const rows = computed(() => {
  const out = []
  let lastDay = ''
  let lastSender = ''
  let lastAt = 0
  for (const m of messages.value ?? []) {
    const day = dayLabel(m.createdAt)
    if (day !== lastDay) {
      out.push({ day, key: `day-${m.id}` })
      lastDay = day
      lastSender = ''
    }
    const at = new Date(m.createdAt).getTime()
    const compact = m.sender?.id === lastSender && at - lastAt < 5 * 60_000 && !m.replyTo
    lastSender = m.sender?.id ?? ''
    lastAt = at
    out.push({ m, compact, key: m.id })
  }
  return out
})

/** Tách "@Họ Tên" của người được nhắc thành đoạn đánh dấu. */
function parts(m) {
  const mentioned = m.mentions.map((x) => byId.value.get(x)).filter(Boolean)
  const people = mentioned.length ? mentioned : (members.value ?? [])
  const names = people.map((p) => p.fullName).filter(Boolean).sort((a, b) => b.length - a.length)
  const body = m.body ?? ''
  if (!names.length) return [{ text: body }]
  const pattern = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')}))`, 'gi')
  const selfName = me.value?.fullName?.toLowerCase()
  return body.split(pattern).map((text, i) => ({ text, mention: i % 2 === 1, self: i % 2 === 1 && text.slice(1).toLowerCase() === selfName }))
}
const onlyFiles = (m) => m.attachments.length > 0 && m.body === (m.attachments.length === 1 ? `📎 ${m.attachments[0].fileName}` : `📎 ${m.attachments.length} tệp`)

async function act(action) {
  error.value = null
  try {
    await action()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
const react = (m, emoji) => act(() => wh(`/api/chat/messages/${m.id}/reactions`, { method: 'POST', body: { emoji } }))
const editingId = ref(null)
const editDraft = ref('')
const saveEdit = (m) => act(async () => {
  await wh(`/api/chat/messages/${m.id}`, { method: 'PUT', body: { body: editDraft.value } })
  editingId.value = null
})
const removeMessage = async (m) => await appConfirm('Xóa tin nhắn này?') && act(() => wh(`/api/chat/messages/${m.id}`, { method: 'DELETE' }))

// Ảnh đính kèm: tải bằng token rồi hiện từ blob (thẻ <img> không gửi được header).
const imageSrc = ref({})
const imageUrls = []
async function loadImage(file) {
  if (!file.image || imageSrc.value[file.id] !== undefined) return
  imageSrc.value = { ...imageSrc.value, [file.id]: null }
  try {
    const res = await fetch(`/wh/api/chat/attachments/${file.id}`, { headers: { Authorization: `Bearer ${whToken()}` } })
    if (!res.ok) throw new Error()
    const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: file.contentType }))
    imageUrls.push(url)
    imageSrc.value = { ...imageSrc.value, [file.id]: url }
  } catch {
    // vẫn còn nút tải tệp
  }
}
watch(messages, (list) => (list ?? []).forEach((m) => m.attachments.forEach(loadImage)), { immediate: true })
const downloadFile = (file) => act(() => downloadWh(`/api/chat/attachments/${file.id}`, file.fileName))

// Soạn tin
const replyTo = ref(null)
const text = ref('')
const caret = ref(0)
const busy = ref(false)
const files = ref([])
const field = ref(null)
const picker = ref(null)
const choice = ref(0)
let lastTyping = 0
const query = computed(() => {
  const before = text.value.slice(0, caret.value)
  const match = /(^|\s)@([^\s@]{0,30})$/.exec(before)
  return match ? { start: before.length - match[2].length - 1, query: match[2].toLowerCase() } : null
})
const suggestions = computed(() =>
  query.value ? (members.value ?? []).filter((p) => p.id !== me.value?.id && p.fullName.toLowerCase().includes(query.value.query)).slice(0, 5) : [],
)
function insertMention(person) {
  if (!query.value) return
  const position = query.value.start + person.fullName.length + 2
  text.value = `${text.value.slice(0, query.value.start)}@${person.fullName} ${text.value.slice(caret.value)}`
  caret.value = position
  requestAnimationFrame(() => {
    field.value?.focus()
    field.value?.setSelectionRange(position, position)
  })
}
function extractMentions(body) {
  const lower = body.toLowerCase()
  return [...(members.value ?? [])]
    .sort((a, b) => b.fullName.length - a.fullName.length)
    .filter((p) => p.id !== me.value?.id && lower.includes(`@${p.fullName.toLowerCase()}`))
    .map((p) => p.id)
}
function onInput(e) {
  text.value = e.target.value
  caret.value = e.target.selectionStart
  choice.value = 0
  // Báo người khác mình đang nhập, tối đa 2,5 giây một lần.
  if (e.target.value.trim() && Date.now() - lastTyping > 2500) {
    lastTyping = Date.now()
    sendRealtime({ type: 'chat.typing', conversationId: id.value })
  }
}
function onKeyDown(e) {
  if (suggestions.value.length) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      choice.value = (choice.value + 1) % suggestions.value.length
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      choice.value = (choice.value - 1 + suggestions.value.length) % suggestions.value.length
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      insertMention(suggestions.value[choice.value % suggestions.value.length])
    }
    return
  }
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    send()
  }
}
function pickFiles(e) {
  const picked = [...(e.target.files ?? [])]
  e.target.value = ''
  const next = [...files.value, ...picked]
  if (next.length > MAX_FILES) return void (error.value = `Mỗi tin nhắn tối đa ${MAX_FILES} tệp.`)
  if (next.some((f) => f.size > MAX_FILE_BYTES) || next.reduce((s, f) => s + f.size, 0) > MAX_TOTAL_BYTES) return void (error.value = 'Tệp quá lớn (tối đa 10 MB mỗi tệp, 30 MB mỗi tin nhắn).')
  error.value = null
  files.value = next
}
async function send() {
  const body = text.value.trim()
  if ((!body && !files.value.length) || busy.value) return
  busy.value = true
  error.value = null
  try {
    if (files.value.length) {
      const form = new FormData()
      files.value.forEach((f) => form.append('files', f))
      if (body) form.append('body', body)
      if (replyTo.value) form.append('replyToId', replyTo.value.id)
      await wh(`/api/chat/conversations/${id.value}/attachments`, { method: 'POST', body: form })
      files.value = []
    } else {
      await wh(`/api/chat/conversations/${id.value}/messages`, { method: 'POST', body: { body, replyToId: replyTo.value?.id ?? null, mentionIds: extractMentions(body) } })
    }
    text.value = ''
    caret.value = 0
    replyTo.value = null
    stick = true
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="msg-pane">
    <header class="msg-head">
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small msg-back" aria-label="Quay lại danh sách" @click="emit('back')">‹</button>
      <div>
        <h2>{{ conversation.kind === 'PROJECT' ? '# ' : '' }}{{ conversation.title }}</h2>
        <p class="wk-muted wk-small" style="margin: 0">
          {{ conversation.kind === 'DIRECT' ? (online ? 'Đang trực tuyến' : 'Ngoại tuyến') : `${members?.length ?? conversation.memberCount} thành viên` }}
        </p>
      </div>
    </header>
    <div ref="scroller" class="msg-scroll" @scroll="onScroll">
      <button v-if="hasMore" type="button" class="wk-btn wk-btn-secondary wk-btn-small msg-older" @click="loadOlder">Tải tin cũ hơn</button>
      <p v-if="messages === null && !error" class="wk-muted">Đang tải…</p>
      <p v-if="messages?.length === 0" class="wk-muted msg-empty">Chưa có tin nhắn nào. Hãy là người mở đầu.</p>
      <template v-for="row in rows" :key="row.key">
        <div v-if="row.day" class="msg-day">{{ row.day }}</div>
        <article v-else class="msg" :class="{ compact: row.compact, own: row.m.sender?.id === me?.id }">
          <span v-if="row.compact" class="msg-gutter wk-muted wk-small">{{ time(row.m.createdAt) }}</span>
          <WkAvatar v-else-if="row.m.sender?.id !== me?.id" :user="row.m.sender" />
          <div class="msg-body">
            <div v-if="!row.compact" class="msg-meta">
              <strong v-if="row.m.sender?.id !== me?.id">{{ row.m.sender?.fullName ?? 'Người dùng đã rời' }}</strong>
              <span class="wk-muted wk-small">{{ time(row.m.createdAt) }}</span>
              <span v-if="row.m.editedAt && !row.m.deleted" class="wk-muted wk-small">(đã sửa)</span>
            </div>
            <div v-if="row.m.replyTo" class="msg-reply">
              <strong>{{ row.m.replyTo.senderName }}</strong> <em v-if="row.m.replyTo.deleted">Tin nhắn đã bị xóa</em><template v-else>{{ row.m.replyTo.snippet }}</template>
            </div>
            <p v-if="row.m.deleted" class="wk-muted msg-deleted">Tin nhắn đã bị xóa</p>
            <form v-else-if="editingId === row.m.id" class="wk-stack" @submit.prevent="saveEdit(row.m)">
              <textarea v-model="editDraft" rows="2" maxlength="4000" aria-label="Sửa tin nhắn" />
              <div class="wk-row">
                <button type="submit" class="wk-btn wk-btn-small" :disabled="!editDraft.trim()">Lưu</button>
                <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="editingId = null">Hủy</button>
              </div>
            </form>
            <template v-else>
              <p v-if="!onlyFiles(row.m)" class="wk-prewrap msg-text">
                <template v-for="(p, i) in parts(row.m)" :key="i"><mark v-if="p.mention" :class="p.self ? 'mention mention-self' : 'mention'">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template>
              </p>
              <div v-for="file in row.m.attachments" :key="file.id" class="msg-attachment">
                <button v-if="file.image && imageSrc[file.id]" type="button" class="msg-image" :aria-label="`Tải ${file.fileName}`" @click="downloadFile(file)">
                  <img :src="imageSrc[file.id]" :alt="file.fileName" loading="lazy" />
                </button>
                <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="downloadFile(file)">📎 {{ file.fileName }} <span class="wk-muted">({{ formatSize(file.size) }})</span></button>
              </div>
            </template>
            <div v-if="seenBy.get(row.m.id)?.length" class="msg-seen wk-small wk-muted" :title="`Đã xem bởi ${seenBy.get(row.m.id).map((p) => p.fullName).join(', ')}`">
              Đã xem
              <span v-if="conversation.kind !== 'DIRECT'" class="msg-seen-avatars"><WkAvatar v-for="p in seenBy.get(row.m.id).slice(0, 5)" :key="p.id" :user="p" /></span>
            </div>
            <div v-if="row.m.reactions.length" class="msg-reactions">
              <button v-for="r in row.m.reactions" :key="r.emoji" type="button" class="reaction" :class="{ on: me && r.userIds.includes(me.id) }" :aria-label="`${r.emoji} ${r.userIds.length}`" @click="react(row.m, r.emoji)">{{ r.emoji }} {{ r.userIds.length }}</button>
            </div>
          </div>
          <div v-if="!row.m.deleted && editingId !== row.m.id" class="msg-actions" role="toolbar" aria-label="Thao tác tin nhắn">
            <button v-for="emoji in EMOJIS" :key="emoji" type="button" class="msg-act" :aria-label="`Thả ${emoji}`" @click="react(row.m, emoji)">{{ emoji }}</button>
            <button type="button" class="msg-act msg-act-text" @click="replyTo = row.m">Trả lời</button>
            <template v-if="row.m.sender?.id === me?.id">
              <button type="button" class="msg-act msg-act-text" @click="(editDraft = row.m.body ?? ''), (editingId = row.m.id)">Sửa</button>
              <button type="button" class="msg-act msg-act-text" @click="removeMessage(row.m)">Xóa</button>
            </template>
          </div>
        </article>
      </template>
    </div>
    <p v-if="error" class="wk-error-line" style="padding: 0 14px">{{ error }}</p>
    <div class="typing" aria-live="polite">
      <template v-if="typingNames.length">
        <span class="typing-dots" aria-hidden="true"><i /><i /><i /></span>
        <span class="wk-small wk-muted">{{ typingLabel(typingNames) }}</span>
      </template>
    </div>
    <div class="composer">
      <div v-if="replyTo" class="composer-reply">
        <span class="wk-small">Đang trả lời <strong>{{ replyTo.sender?.fullName }}</strong>: {{ replyTo.body?.slice(0, 80) }}</span>
        <button type="button" class="link-button wk-small" @click="replyTo = null">Hủy</button>
      </div>
      <ul v-if="suggestions.length" class="mention-list" role="listbox" aria-label="Gợi ý nhắc đến">
        <li v-for="(p, i) in suggestions" :key="p.id">
          <button type="button" role="option" :aria-selected="i === choice % suggestions.length" :class="{ on: i === choice % suggestions.length }" @mousedown.prevent="insertMention(p)">
            <WkAvatar :user="p" /> {{ p.fullName }}
          </button>
        </li>
      </ul>
      <ul v-if="files.length" class="composer-files">
        <li v-for="(f, i) in files" :key="`${f.name}-${i}`" class="composer-reply">
          <span class="wk-small">📎 {{ f.name }} ({{ formatSize(f.size) }})</span>
          <button type="button" class="link-button wk-small" :aria-label="`Bỏ ${f.name}`" @click="files = files.filter((_, j) => j !== i)">Bỏ tệp</button>
        </li>
      </ul>
      <div class="composer-row">
        <input ref="picker" type="file" multiple hidden aria-label="Chọn tệp đính kèm" @change="pickFiles" />
        <button type="button" class="wk-btn wk-btn-secondary" aria-label="Đính kèm tệp" title="Đính kèm tệp" @click="picker.click()">📎</button>
        <textarea
          ref="field"
          rows="2"
          :value="text"
          maxlength="4000"
          placeholder="Nhập tin nhắn… (@ để nhắc đến, Enter để gửi, Shift+Enter xuống dòng)"
          aria-label="Tin nhắn"
          @input="onInput"
          @keydown="onKeyDown"
          @keyup="caret = $event.target.selectionStart"
          @click="caret = $event.target.selectionStart"
        />
        <button type="button" class="wk-btn" :disabled="busy || (!text.trim() && !files.length)" @click="send">Gửi</button>
      </div>
    </div>
  </div>
</template>
