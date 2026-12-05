<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { socket } from '@/utils/socket'
import { apiError, fmtDateTime, fromNow, initials } from './shared'
import { adminSupport } from './supportState'

/**
 * Hỗ trợ khách hàng: hộp thư chung của quản trị viên. Trái: danh sách cuộc trò chuyện (lọc, tìm). Giữa: tin nhắn, trả lời,
 * ghi chú nội bộ (khách không thấy), mẫu trả lời nhanh (lưu trên máy). Phải: thông tin khách hàng.
 * Tab "Câu bot chưa trả lời được": câu hỏi ẩn danh để bổ sung hướng dẫn.
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()
const backend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

const view = ref(route.query.view === 'questions' ? 'questions' : 'inbox')
const filter = ref('active')
const search = ref('')
const threads = ref([])
const summary = ref({ open: 0, pending: 0, closed: 0, unreadThreads: 0 })
const loadingList = ref(false)
const failure = ref('')

const selectedId = ref(route.query.t ? String(route.query.t) : '')
const detail = ref(null)
const loadingDetail = ref(false)
const draft = ref('')
const asNote = ref(false)
const sending = ref(false)
const userTyping = ref(false)
let typingTimer = null
const bodyEl = ref(null)

const STATUS = { open: { label: 'Chờ trả lời', cls: 'warn' }, pending: { label: 'Đã trả lời', cls: 'ok' }, closed: { label: 'Đã giải quyết', cls: '' } }
const FILTERS = [
  ['active', 'Đang mở'],
  ['unread', 'Chưa đọc'],
  ['open', 'Chờ trả lời'],
  ['closed', 'Đã giải quyết'],
  ['all', 'Tất cả'],
]
const avatarUrl = (u) => (u?.avatar ? (u.avatar.startsWith('http') ? u.avatar : `${backend}${u.avatar}`) : null)

let searchTimer = null
async function loadThreads() {
  loadingList.value = true
  failure.value = ''
  try {
    const params = { q: search.value || undefined }
    if (filter.value === 'unread') params.unread = 1
    else if (filter.value !== 'all') params.status = filter.value
    const { data } = await axiosClient.get('/api/support/admin/threads', { params })
    threads.value = data.data.threads
    summary.value = data.data.summary
    adminSupport.unread = data.data.summary.unreadThreads
  } catch (e) {
    failure.value = apiError(e, 'Không tải được hộp thư')
  } finally {
    loadingList.value = false
  }
}
watch(filter, loadThreads)
watch(search, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(loadThreads, 300)
})

async function select(id) {
  if (!id) return
  selectedId.value = id
  router.replace({ query: { ...route.query, t: id } })
  loadingDetail.value = true
  try {
    const { data } = await axiosClient.get(`/api/support/admin/threads/${id}`)
    detail.value = data.data
    scrollDown()
    if (data.data.thread.unreadAdmin) await markRead(id)
  } catch (e) {
    toast.error(apiError(e, 'Không mở được cuộc trò chuyện'))
  } finally {
    loadingDetail.value = false
  }
}
async function markRead(id) {
  try {
    const { data } = await axiosClient.post(`/api/support/admin/threads/${id}/read`)
    patchThread(data.data)
  } catch {
    /* bỏ qua */
  }
}
function patchThread(t) {
  if (!t) return
  const i = threads.value.findIndex((x) => x.id === t.id)
  const before = i >= 0 ? threads.value[i].unreadAdmin > 0 : detail.value?.thread.id === t.id ? detail.value.thread.unreadAdmin > 0 : null
  if (i >= 0) threads.value[i] = { ...threads.value[i], ...t, user: t.user ?? threads.value[i].user }
  if (detail.value?.thread.id === t.id) detail.value.thread = { ...detail.value.thread, ...t, user: t.user ?? detail.value.thread.user }
  // số cuộc trò chuyện chưa đọc (toàn hộp thư, không chỉ trang đang lọc): cộng/trừ theo thay đổi của cuộc này
  const after = t.unreadAdmin > 0
  if (before !== null && before !== after) summary.value.unreadThreads = Math.max(0, summary.value.unreadThreads + (after ? 1 : -1))
  adminSupport.unread = summary.value.unreadThreads
}

async function send() {
  const body = draft.value.trim()
  if (!body || !detail.value || sending.value) return
  sending.value = true
  try {
    const { data } = await axiosClient.post(`/api/support/admin/threads/${detail.value.thread.id}/reply`, { body, note: asNote.value })
    if (!detail.value.messages.some((m) => m.id === data.data.message.id)) detail.value.messages.push(data.data.message)
    patchThread(data.data.thread)
    draft.value = ''
    asNote.value = false
    scrollDown()
  } catch (e) {
    toast.error(apiError(e, 'Không gửi được'))
  } finally {
    sending.value = false
  }
}
async function setStatus(status) {
  try {
    const { data } = await axiosClient.patch(`/api/support/admin/threads/${detail.value.thread.id}`, { status })
    patchThread(data.data)
    toast.success(status === 'closed' ? 'Đã đánh dấu đã giải quyết' : 'Đã mở lại')
    if (status === 'closed') select(detail.value.thread.id)
  } catch (e) {
    toast.error(apiError(e))
  }
}
let lastTyping = 0
function onDraftInput() {
  if (asNote.value || !detail.value) return
  const now = Date.now()
  if (now - lastTyping > 3000) {
    lastTyping = now
    socket.emit('support:typing', { userId: detail.value.thread.userId })
  }
}
function onEnter(e) {
  if (e.isComposing || e.shiftKey) return
  e.preventDefault()
  send()
}
function scrollDown() {
  nextTick(() => {
    if (bodyEl.value) bodyEl.value.scrollTop = bodyEl.value.scrollHeight
  })
}

// ---------------------------------------------------------------- mẫu trả lời nhanh (lưu trên máy này)
const TPL_KEY = 'forge.supportTemplates'
const DEFAULT_TPL = [
  'Chào bạn, mình đã nhận được yêu cầu và đang kiểm tra, sẽ phản hồi sớm nhất.',
  'Bạn có thể gửi ảnh chụp màn hình hoặc mô tả các bước dẫn tới lỗi giúp mình không?',
  'Mình đã xử lý xong, bạn tải lại trang (F5) và thử lại giúp mình nhé.',
  'Gói hiện tại của bạn đã chạm giới hạn. Mình đã nâng gói, bạn thử lại nhé.',
]
const templates = ref(JSON.parse(localStorage.getItem(TPL_KEY) || 'null') ?? DEFAULT_TPL)
watch(templates, (v) => localStorage.setItem(TPL_KEY, JSON.stringify(v)), { deep: true })
const showTpl = ref(false)
function useTpl(t) {
  draft.value = draft.value ? `${draft.value}\n${t}` : t
  showTpl.value = false
}
function saveTpl() {
  const t = draft.value.trim()
  if (!t) return toast.info('Soạn nội dung ở ô trả lời rồi bấm lưu thành mẫu')
  if (!templates.value.includes(t)) templates.value.push(t)
  toast.success('Đã lưu mẫu trả lời')
}
function removeTpl(i) {
  templates.value.splice(i, 1)
}

// ---------------------------------------------------------------- câu bot chưa trả lời được
const questions = ref([])
const REASONS = { no_match: 'Không có hướng dẫn', out_of_scope: 'Ngoài phạm vi', handoff: 'Chuyển cho admin' }
async function loadQuestions() {
  try {
    const { data } = await axiosClient.get('/api/support/admin/questions')
    questions.value = data.data
  } catch (e) {
    toast.error(apiError(e, 'Không tải được danh sách câu hỏi'))
  }
}
async function dismissQuestion(q) {
  try {
    await axiosClient.delete(`/api/support/admin/questions/${q.id}`)
    questions.value = questions.value.filter((x) => x.id !== q.id)
  } catch (e) {
    toast.error(apiError(e))
  }
}
watch(view, (v) => {
  router.replace({ query: { ...route.query, view: v === 'questions' ? 'questions' : undefined } })
  if (v === 'questions') loadQuestions()
})

// ---------------------------------------------------------------- realtime
function onMessage(p) {
  if (!p?.threadId) return
  if (p.thread) {
    const i = threads.value.findIndex((x) => x.id === p.threadId)
    if (i >= 0) patchThread(p.thread)
    else loadThreads()
    threads.value.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt))
  }
  if (detail.value?.thread.id === p.threadId && p.message && !detail.value.messages.some((m) => m.id === p.message.id)) {
    detail.value.messages.push(p.message)
    if (p.message.from === 'user') {
      userTyping.value = false
      if (!document.hidden) markRead(p.threadId)
    }
    scrollDown()
  }
}
function onThread(p) {
  patchThread(p?.thread)
}
function onSeen(p) {
  if (detail.value?.thread.id === p?.threadId && p.by === 'user') detail.value.thread.userSeenAt = p.at
}
function onTyping(p) {
  if (p?.by !== 'user' || detail.value?.thread.userId !== p.userId) return
  userTyping.value = true
  clearTimeout(typingTimer)
  typingTimer = setTimeout(() => (userTyping.value = false), 6000)
}
onMounted(() => {
  socket.on('support:message', onMessage)
  socket.on('support:thread', onThread)
  socket.on('support:seen', onSeen)
  socket.on('support:typing', onTyping)
  loadThreads()
  if (selectedId.value) select(selectedId.value)
  if (view.value === 'questions') loadQuestions()
})
onBeforeUnmount(() => {
  socket.off('support:message', onMessage)
  socket.off('support:thread', onThread)
  socket.off('support:seen', onSeen)
  socket.off('support:typing', onTyping)
  clearTimeout(typingTimer)
  clearTimeout(searchTimer)
})

const t = computed(() => detail.value?.thread)
const customer = computed(() => detail.value?.user)
const lastAdminMsg = computed(() => { const m = [...(detail.value?.messages ?? [])].reverse().find((x) => x.from === 'user' || x.from === 'admin'); return m?.from === 'admin' ? m : null })
const seenByUser = computed(() => !!(lastAdminMsg.value && t.value?.userSeenAt && new Date(t.value.userSeenAt) >= new Date(lastAdminMsg.value.at)))
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Hỗ trợ khách hàng</h1>
      <p>Tin nhắn người dùng gửi từ khung chat góc dưới bên phải. Mọi quản trị viên dùng chung hộp thư này.</p>
    </div>
    <div class="ad-seg" role="group" aria-label="Chế độ xem">
      <button type="button" :class="{ on: view === 'inbox' }" @click="view = 'inbox'">Hộp thư <b v-if="summary.unreadThreads" class="sp-count">{{ summary.unreadThreads }}</b></button>
      <button type="button" :class="{ on: view === 'questions' }" @click="view = 'questions'">Câu bot chưa trả lời được</button>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <section v-if="view === 'inbox'" class="sp-inbox wk-card">
    <!-- danh sách -->
    <aside class="sp-list">
      <div class="sp-list-tools">
        <input v-model="search" class="ad-input" type="search" placeholder="Tìm tên, email, nội dung…" aria-label="Tìm cuộc trò chuyện" />
        <div class="sp-filters">
          <button v-for="[k, label] in FILTERS" :key="k" type="button" :class="{ on: filter === k }" @click="filter = k">
            {{ label }}<template v-if="k === 'unread' && summary.unreadThreads"> ({{ summary.unreadThreads }})</template>
          </button>
        </div>
      </div>
      <p v-if="loadingList && !threads.length" class="ad-empty">Đang tải…</p>
      <p v-else-if="!threads.length" class="ad-empty">Không có cuộc trò chuyện nào.</p>
      <ul v-else class="sp-threads">
        <li v-for="th in threads" :key="th.id">
          <button type="button" class="sp-thread" :class="{ on: th.id === selectedId, unread: th.unreadAdmin > 0 }" @click="select(th.id)">
            <span class="ad-avatar">
              <img v-if="avatarUrl(th.user)" :src="avatarUrl(th.user)" alt="" />
              <template v-else>{{ initials(th.user?.name, th.user?.email) }}</template>
            </span>
            <span class="sp-thread-main">
              <span class="sp-thread-top">
                <strong data-no-i18n>{{ th.user?.name || th.user?.email || 'Người dùng' }}</strong>
                <time>{{ fromNow(th.lastAt) }}</time>
              </span>
              <span class="sp-preview" data-no-i18n>{{ th.lastFrom === 'admin' ? 'Bạn: ' : '' }}{{ th.preview }}</span>
              <span class="sp-thread-tags">
                <span class="ad-pill" :class="STATUS[th.status]?.cls">{{ STATUS[th.status]?.label }}</span>
                <b v-if="th.unreadAdmin" class="sp-count">{{ th.unreadAdmin }}</b>
              </span>
            </span>
          </button>
        </li>
      </ul>
    </aside>

    <!-- cuộc trò chuyện -->
    <div class="sp-chat">
      <div v-if="!detail" class="ad-empty sp-placeholder">
        <span class="material-symbols-outlined">forum</span>
        <p>{{ loadingDetail ? 'Đang mở…' : 'Chọn một cuộc trò chuyện bên trái.' }}</p>
      </div>
      <template v-else>
        <header class="sp-chat-head">
          <div>
            <strong data-no-i18n>{{ customer?.name || customer?.email }}</strong>
            <span class="ad-pill" :class="STATUS[t.status]?.cls">{{ STATUS[t.status]?.label }}</span>
          </div>
          <div class="wk-row">
            <button v-if="t.status !== 'closed'" class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="setStatus('closed')">
              <span class="material-symbols-outlined">task_alt</span> Đã giải quyết
            </button>
            <button v-else class="wk-btn wk-btn-secondary wk-btn-small" type="button" @click="setStatus('open')">Mở lại</button>
          </div>
        </header>
        <div ref="bodyEl" class="sp-messages">
          <template v-for="m in detail.messages" :key="m.id">
            <p v-if="m.from === 'system'" class="sp-system">{{ m.body }} · {{ fmtDateTime(m.at) }}</p>
            <div v-else class="sp-msg" :class="m.from">
              <small>
                <template v-if="m.from === 'user'">{{ customer?.name || 'Khách' }}</template>
                <template v-else-if="m.from === 'note'">Ghi chú nội bộ · {{ m.author?.name }}</template>
                <template v-else>{{ m.author?.name || 'Quản trị viên' }}</template>
                · {{ fmtDateTime(m.at) }}
              </small>
              <p data-no-i18n>{{ m.body }}</p>
              <span v-if="m.context?.page" class="sp-ctx" data-no-i18n>
                <span class="material-symbols-outlined">link</span>
                <a :href="m.context.page" target="_blank" rel="noopener">{{ m.context.page }}</a>
              </span>
            </div>
          </template>
          <p v-if="seenByUser" class="sp-seen">Khách đã xem</p>
          <p v-if="userTyping" class="sp-typing">{{ customer?.name || 'Khách' }} đang gõ…</p>
        </div>
        <footer class="sp-compose" :class="{ note: asNote }">
          <textarea
            v-model="draft"
            rows="3"
            maxlength="4000"
            :placeholder="asNote ? 'Ghi chú nội bộ (khách không thấy)…' : 'Trả lời khách… (Enter để gửi, Shift+Enter xuống dòng)'"
            aria-label="Nội dung trả lời"
            @input="onDraftInput"
            @keydown.enter="onEnter"
          ></textarea>
          <div class="sp-compose-bar">
            <label class="sp-note-toggle"><input v-model="asNote" type="checkbox" /> Ghi chú nội bộ</label>
            <div class="sp-tpl">
              <button class="wk-btn wk-btn-secondary wk-btn-small" type="button" :aria-expanded="showTpl" @click="showTpl = !showTpl">
                <span class="material-symbols-outlined">quickreply</span> Mẫu trả lời
              </button>
              <div v-if="showTpl" class="sp-tpl-menu" role="menu">
                <div v-for="(tp, i) in templates" :key="i" class="sp-tpl-item">
                  <button type="button" role="menuitem" @click="useTpl(tp)">{{ tp }}</button>
                  <button type="button" class="ad-icon-btn" aria-label="Xoá mẫu" @click="removeTpl(i)"><span class="material-symbols-outlined">close</span></button>
                </div>
                <button type="button" class="sp-tpl-save" @click="saveTpl">+ Lưu nội dung đang soạn thành mẫu</button>
              </div>
            </div>
            <button class="wk-btn wk-btn-primary wk-btn-small" type="button" :disabled="!draft.trim() || sending" @click="send">
              {{ asNote ? 'Lưu ghi chú' : 'Gửi' }}
            </button>
          </div>
        </footer>
      </template>
    </div>

    <!-- khách hàng -->
    <aside v-if="customer" class="sp-customer">
      <span class="ad-avatar sp-big">
        <img v-if="avatarUrl({ avatar: customer.avatar_url })" :src="avatarUrl({ avatar: customer.avatar_url })" alt="" />
        <template v-else>{{ initials(customer.name, customer.email) }}</template>
      </span>
      <strong data-no-i18n>{{ customer.name || '—' }}</strong>
      <span class="sp-muted" data-no-i18n>{{ customer.email }}</span>
      <dl>
        <dt>Trạng thái</dt>
        <dd><span class="ad-pill" :class="customer.status === 'INACTIVE' ? 'bad' : 'ok'">{{ customer.status === 'INACTIVE' ? 'Đã khoá' : 'Hoạt động' }}</span></dd>
        <dt>Tham gia</dt>
        <dd>{{ fmtDateTime(customer.created_at) }}</dd>
        <dt>Bắt đầu trò chuyện</dt>
        <dd>{{ fmtDateTime(t.created_at ?? detail.messages[0]?.at) }}</dd>
      </dl>
      <router-link class="wk-btn wk-btn-secondary wk-btn-small" :to="`/admin/users/${customer._id}`">
        <span class="material-symbols-outlined">person</span> Chi tiết, gói, giới hạn AI
      </router-link>
    </aside>
  </section>

  <section v-else class="wk-card">
    <p class="sp-muted sp-q-intro">
      Câu hỏi trợ lý hướng dẫn chưa trả lời được, gộp theo nội dung (không lưu ai hỏi). Câu hỏi lặp lại nhiều là dấu hiệu cần bổ sung bài
      hướng dẫn (backend <code>features/support/domain/helpArticles.ts</code>) hoặc cải thiện giao diện.
    </p>
    <p v-if="!questions.length" class="ad-empty">Chưa có câu hỏi nào.</p>
    <div v-else class="ad-table-wrap">
      <table class="ad-table">
        <thead><tr><th>Câu hỏi</th><th>Lý do</th><th>Số lần</th><th>Trang</th><th>Gần nhất</th><th></th></tr></thead>
        <tbody>
          <tr v-for="q in questions" :key="q.id">
            <td data-no-i18n>{{ q.text }}</td>
            <td><span class="ad-pill">{{ REASONS[q.reason] || q.reason }}</span></td>
            <td>{{ q.count }}</td>
            <td class="sp-muted" data-no-i18n>{{ q.page || '—' }}</td>
            <td>{{ fromNow(q.lastAt) }}</td>
            <td><button class="ad-icon-btn" type="button" title="Đã xử lý, bỏ khỏi danh sách" aria-label="Bỏ khỏi danh sách" @click="dismissQuestion(q)"><span class="material-symbols-outlined">done</span></button></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.sp-inbox { display: grid; grid-template-columns: 300px minmax(0, 1fr) 240px; padding: 0; min-height: 0; height: calc(100vh - 190px); overflow: hidden; }
.sp-list { border-right: 1px solid var(--border); display: flex; flex-direction: column; min-height: 0; }
.sp-list-tools { padding: 12px; display: flex; flex-direction: column; gap: 8px; border-bottom: 1px solid var(--border); }
.sp-filters { display: flex; flex-wrap: wrap; gap: 4px; }
.sp-filters button { border: 1px solid var(--border); background: var(--surface); color: var(--muted); border-radius: 999px; padding: 3px 9px; font: inherit; font-size: 12px; cursor: pointer; }
.sp-filters button.on { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.sp-threads { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; }
.sp-thread { width: 100%; display: flex; gap: 10px; padding: 11px 12px; border: 0; border-bottom: 1px solid var(--border); background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sp-thread:hover { background: var(--sunken); }
.sp-thread.on { background: var(--sunken); box-shadow: inset 3px 0 0 var(--ink); }
.sp-thread-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.sp-thread-top { display: flex; justify-content: space-between; gap: 8px; }
.sp-thread-top strong { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.sp-thread.unread .sp-thread-top strong, .sp-thread.unread .sp-preview { font-weight: 700; color: var(--text); }
.sp-thread-top time { font-size: 11.5px; color: var(--muted); white-space: nowrap; }
.sp-preview { font-size: 12.5px; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-thread-tags { display: flex; gap: 6px; align-items: center; }
.sp-count { min-width: 18px; height: 18px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; display: inline-grid; place-items: center; padding: 0 5px; margin-left: 4px; }

.sp-chat { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.sp-placeholder { margin: auto; }
.sp-placeholder .material-symbols-outlined { font-size: 40px; }
.sp-chat-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 16px; border-bottom: 1px solid var(--border); }
.sp-chat-head > div:first-child { display: flex; align-items: center; gap: 8px; min-width: 0; }
.sp-messages { flex: 1; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.sp-msg { max-width: 75%; display: flex; flex-direction: column; gap: 4px; }
.sp-msg small { font-size: 11.5px; color: var(--muted); }
.sp-msg p { margin: 0; padding: 9px 12px; border-radius: 12px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13.5px; line-height: 1.5; }
.sp-msg.user { align-self: flex-start; }
.sp-msg.user p { background: var(--sunken); }
.sp-msg.admin { align-self: flex-end; align-items: flex-end; }
.sp-msg.admin p { background: var(--ink); color: var(--ink-text); }
.sp-msg.note { align-self: flex-end; align-items: flex-end; }
.sp-msg.note p { background: var(--warning-soft); color: var(--text); border: 1px dashed var(--warning); }
.sp-ctx { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; color: var(--muted); max-width: 100%; }
.sp-ctx a { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-ctx .material-symbols-outlined { font-size: 14px; }
.sp-system { align-self: center; font-size: 12px; color: var(--muted); margin: 0; }
.sp-seen, .sp-typing { align-self: flex-end; margin: -6px 0 0; font-size: 11.5px; color: var(--muted); }
.sp-typing { align-self: flex-start; }
.sp-compose { border-top: 1px solid var(--border); padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.sp-compose.note { background: var(--warning-soft); }
.sp-compose textarea { resize: vertical; min-height: 64px; max-height: 240px; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); color: var(--text); padding: 9px 11px; font: inherit; font-size: 13.5px; }
.sp-compose-bar { display: flex; align-items: center; gap: 8px; }
.sp-note-toggle { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--muted); margin-right: auto; cursor: pointer; }
.sp-tpl { position: relative; }
.sp-tpl-menu { position: absolute; bottom: calc(100% + 6px); right: 0; width: 360px; max-height: 320px; overflow-y: auto; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; box-shadow: var(--shadow-pop); padding: 6px; z-index: 20; }
.sp-tpl-item { display: flex; align-items: flex-start; gap: 4px; }
.sp-tpl-item > button:first-child { flex: 1; text-align: left; border: 0; background: none; color: var(--text); font: inherit; font-size: 12.5px; padding: 7px 8px; border-radius: 8px; cursor: pointer; line-height: 1.4; }
.sp-tpl-item > button:first-child:hover { background: var(--sunken); }
.sp-tpl-save { width: 100%; border: 0; border-top: 1px solid var(--border); background: none; color: var(--muted); font: inherit; font-size: 12.5px; padding: 8px; cursor: pointer; text-align: left; margin-top: 4px; }

.sp-customer { border-left: 1px solid var(--border); padding: 18px 14px; display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; overflow-y: auto; }
.sp-big { width: 56px; height: 56px; font-size: 20px; margin-bottom: 6px; }
.sp-customer dl { width: 100%; margin: 12px 0; text-align: left; font-size: 12.5px; display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; }
.sp-customer dt { color: var(--muted); }
.sp-customer dd { margin: 0; text-align: right; }
.sp-muted { color: var(--muted); font-size: 12.5px; overflow-wrap: anywhere; }
.sp-q-intro { margin: 0 0 12px; line-height: 1.5; }

@media (max-width: 1100px) {
  .sp-inbox { grid-template-columns: 260px minmax(0, 1fr); }
  .sp-customer { display: none; }
}
@media (max-width: 760px) {
  .sp-inbox { grid-template-columns: 1fr; height: auto; }
  .sp-list { border-right: 0; max-height: 40vh; }
  .sp-chat { min-height: 60vh; border-top: 1px solid var(--border); }
}
</style>
