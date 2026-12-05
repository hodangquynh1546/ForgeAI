<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { socket } from '@/utils/socket'
import { isAdmin } from '@/utils/authGuard'
import AnimatedLogo from '@/components/AnimatedLogo.vue'
import { helpTarget, openSupport, renderBotText, support } from '@/composables/useSupport'

/**
 * Khung chat hỗ trợ ở góc dưới bên phải (mọi trang của người dùng, trừ trang đăng nhập và trang quản trị):
 *  - "Trợ lý hướng dẫn": bot chỉ hướng dẫn cách dùng hệ thống (backend tìm bài hướng dẫn + AI rẻ; không đọc dữ liệu dự án,
 *    không trừ lượt AI của người dùng). Lịch sử chat với bot chỉ nằm trong tab trình duyệt (sessionStorage).
 *  - "Nhắn admin": cuộc trò chuyện thật với quản trị viên (realtime qua socket, có "đã xem").
 */
const route = useRoute()
const router = useRouter()
const toast = useToast()

const HIDDEN = /^\/(login|register|forgot-password|reset-password|change-password|verify|oauth|admin|devices)/
const visible = computed(() => !!localStorage.getItem('accessToken') && !HIDDEN.test(route.path) && !isAdmin() && route.name !== 'NotFound')
const currentProjectId = computed(() => (route.path.startsWith('/project/') ? String(route.params.id || '') : ''))
// nút "Mở" của bài hướng dẫn thuộc một tab dự án: dự án đang mở, không thì dự án mở gần nhất
const projectId = computed(() => currentProjectId.value || localStorage.getItem('forge.lastProject') || '')

// ---------------------------------------------------------------- gợi ý theo trang
const SUGGEST = {
  editor: ['Thêm đầu vào thế nào?', 'Khôi phục use case bị sửa nhầm', 'Xuất SRS ra Word'],
  testcases: ['Sinh test case bằng AI', 'Xuất test case ra Excel', '"Cần xem lại" là gì?'],
  database: ['Sinh schema CSDL bằng AI', 'Xuất file SQL', 'Tìm nhanh một bảng'],
  uml: ['Dựng sơ đồ từ use case', 'Xuất sơ đồ ra ảnh'],
  work: ['Tạo sprint', 'Giao việc cho thành viên', 'Sửa hàng loạt ở Backlog'],
  'ai-copilot': ['Trợ lý AI làm được gì?', 'Áp dụng đề xuất của AI'],
  home: ['Tạo dự án mới', 'Mời thành viên vào dự án', 'Khôi phục dự án đã xoá', 'Phím tắt hữu ích'],
}
const pageKey = computed(() => {
  const m = /^\/project\/[^/]+\/([^/]+)/.exec(route.path)
  return m ? (m[1] === 'output' ? 'editor' : m[1]) : 'home'
})
const suggestions = computed(() => SUGGEST[pageKey.value] ?? SUGGEST.home)

// ---------------------------------------------------------------- bot
const BOT_KEY = 'forge.supportBot'
const botMsgs = ref(JSON.parse(sessionStorage.getItem(BOT_KEY) || '[]'))
watch(botMsgs, (v) => sessionStorage.setItem(BOT_KEY, JSON.stringify(v.slice(-40))), { deep: true })
const botBusy = ref(false)
const botInput = ref('')

async function askBot(text) {
  const q = String(text ?? botInput.value).trim()
  if (!q || botBusy.value) return
  botInput.value = ''
  const history = botMsgs.value.filter((m) => m.role === 'user' || m.role === 'assistant').slice(-6).map((m) => ({ role: m.role, text: m.text }))
  botMsgs.value.push({ role: 'user', text: q })
  botBusy.value = true
  scrollDown()
  try {
    const { data } = await axiosClient.post('/api/support/bot', { question: q, page: route.path, history })
    const d = data.data
    botMsgs.value.push({ role: 'assistant', text: d.answer, sources: d.sources, handoff: d.handoff, question: q, mode: d.mode })
  } catch (e) {
    botMsgs.value.push({ role: 'assistant', text: e?.response?.data?.message || 'Trợ lý đang bận, bạn thử lại sau hoặc nhắn admin nhé.', handoff: true, question: q })
  } finally {
    botBusy.value = false
    scrollDown()
  }
}
function openSource(s) {
  const to = helpTarget(s, projectId.value)
  if (!to) return toast.info('Mở một dự án trước, rồi bấm lại để tới đúng tab.')
  router.push(to)
}
function handoff(m) {
  axiosClient.post('/api/support/bot/handoff', { question: m.question, page: route.path }).catch(() => undefined)
  support.draft = `Mình cần hỗ trợ: ${m.question}`
  switchTab('admin')
}
function clearBot() {
  botMsgs.value = []
}

// ---------------------------------------------------------------- nhắn admin
const thread = ref(null)
const messages = ref([])
const loadingThread = ref(false)
const sending = ref(false)
const CTX_KEY = 'forge.supportContext'
const withContext = ref(localStorage.getItem(CTX_KEY) !== '0')
watch(withContext, (v) => localStorage.setItem(CTX_KEY, v ? '1' : '0'))
const adminTyping = ref(false)
let typingTimer = null

async function loadThread() {
  loadingThread.value = true
  try {
    const { data } = await axiosClient.get('/api/support/thread')
    thread.value = data.data.thread
    messages.value = data.data.messages
  } catch {
    /* axiosClient báo lỗi phiên */
  } finally {
    loadingThread.value = false
    scrollDown()
  }
}
async function markRead(force = false) {
  if (!support.open || support.tab !== 'admin' || document.hidden) return
  if (!force && !support.unread && !thread.value?.unreadUser) return
  support.unread = 0
  if (thread.value) thread.value.unreadUser = 0
  await axiosClient.post('/api/support/read').catch(() => undefined)
}
async function sendToAdmin() {
  const body = support.draft.trim()
  if (!body || sending.value) return
  sending.value = true
  try {
    const context = withContext.value ? { page: route.fullPath, project_id: currentProjectId.value || null, agent: navigator.userAgent.slice(0, 200) } : null
    const { data } = await axiosClient.post('/api/support/messages', { body, context })
    thread.value = data.data.thread
    if (!messages.value.some((m) => m.id === data.data.message.id)) messages.value.push(data.data.message)
    support.draft = ''
    scrollDown()
  } catch (e) {
    toast.error(e?.response?.data?.message || 'Không gửi được tin nhắn')
  } finally {
    sending.value = false
  }
}
let lastTypingSent = 0
function onDraftInput() {
  const now = Date.now()
  if (now - lastTypingSent > 3000 && thread.value) {
    lastTypingSent = now
    socket.emit('support:typing', {})
  }
}
// "Đã xem" chỉ có nghĩa khi tin cuối cùng (bỏ tin hệ thống) là của mình
const lastMine = computed(() => { const m = [...messages.value].reverse().find((x) => x.from !== 'system'); return m?.from === 'user' ? m : null })
const seenByAdmin = computed(() => !!(lastMine.value && thread.value?.adminSeenAt && new Date(thread.value.adminSeenAt) >= new Date(lastMine.value.at)))

// ---------------------------------------------------------------- realtime
function onMessage(p) {
  const m = p?.message
  if (!m) return
  if (m.id && messages.value.some((x) => x.id === m.id)) return
  if (thread.value || m.from !== 'user') messages.value.push(m)
  if (m.from === 'admin') {
    adminTyping.value = false
    if (support.open && support.tab === 'admin' && !document.hidden) markRead(true) // đang mở đúng tab: đọc luôn
    else {
      support.unread = p.unread ?? support.unread + 1
      const text = String(m.body || '').replace(/\s+/g, ' ').trim()
      toast.info(`Quản trị viên: ${text.length > 120 ? text.slice(0, 120) + '…' : text}`, { onClick: () => openSupport('admin') })
    }
  }
  if (!thread.value) loadThread()
  scrollDown()
}
function onSeen(p) {
  if (p?.by === 'admin' && thread.value) thread.value.adminSeenAt = p.at
}
function onTyping(p) {
  if (p?.by !== 'admin') return
  adminTyping.value = true
  clearTimeout(typingTimer)
  typingTimer = setTimeout(() => (adminTyping.value = false), 6000)
}

async function refreshUnread() {
  if (!visible.value) return
  try {
    const { data } = await axiosClient.get('/api/support/unread')
    support.unread = data.data.unread
  } catch {
    /* bỏ qua */
  }
}

// ---------------------------------------------------------------- mở / đóng
const panel = ref(null)
const bodyEl = ref(null)
const draftEl = ref(null)
const botInputEl = ref(null)
function scrollDown() {
  nextTick(() => {
    if (bodyEl.value) bodyEl.value.scrollTop = bodyEl.value.scrollHeight
  })
}
function switchTab(t) {
  support.tab = t
}
function toggle() {
  support.open = !support.open
}
watch(
  () => [support.open, support.tab],
  ([open, tab]) => {
    if (!open) return
    if (tab === 'admin') {
      if (!thread.value && !loadingThread.value) loadThread()
      else markRead()
    }
    scrollDown()
    nextTick(() => (tab === 'admin' ? draftEl.value : botInputEl.value)?.focus())
  },
)
watch(thread, (t) => {
  if (t) markRead()
})
// liên kết trong email / thông báo: ?support=admin
watch(
  () => route.query.support,
  (v) => {
    if (!v || !visible.value) return
    openSupport(v === 'admin' ? 'admin' : 'bot')
    router.replace({ query: Object.fromEntries(Object.entries(route.query).filter(([k]) => k !== 'support')) })
  },
  { immediate: true },
)
function onWindowOpen(e) {
  openSupport(e?.detail?.tab, e?.detail?.draft)
}
function onKey(e) {
  if (e.key === 'Escape' && support.open) support.open = false
}
function onVisibility() {
  if (!document.hidden) markRead()
}
onMounted(() => {
  socket.on('support:message', onMessage)
  socket.on('support:seen', onSeen)
  socket.on('support:typing', onTyping)
  socket.on('connect', refreshUnread)
  window.addEventListener('forge:support', onWindowOpen)
  window.addEventListener('keydown', onKey)
  document.addEventListener('visibilitychange', onVisibility)
  refreshUnread()
  if (support.open && support.tab === 'admin') loadThread() // khung đã mở sẵn (vd. từ thông báo) trước khi gắn
})
onBeforeUnmount(() => {
  socket.off('support:message', onMessage)
  socket.off('support:seen', onSeen)
  socket.off('support:typing', onTyping)
  socket.off('connect', refreshUnread)
  window.removeEventListener('forge:support', onWindowOpen)
  window.removeEventListener('keydown', onKey)
  document.removeEventListener('visibilitychange', onVisibility)
  clearTimeout(typingTimer)
})
// đổi tài khoản (đăng xuất → đăng nhập người khác): bỏ dữ liệu cũ
watch(visible, (v) => {
  if (!v) {
    support.open = false
    thread.value = null
    messages.value = []
    return
  }
  refreshUnread()
})

const dtf = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
const when = (v) => (v ? dtf.format(new Date(v)) : '')
function onEnter(e, send) {
  if (e.isComposing || e.shiftKey) return
  e.preventDefault()
  send()
}
</script>

<template>
  <div v-if="visible" class="sw-root">
    <transition name="sw-pop">
      <section v-if="support.open" ref="panel" class="sw-panel" role="dialog" aria-label="Trợ giúp ForgeAI">
        <header class="sw-head">
          <AnimatedLogo :size="28" :animated="false" />
          <div class="sw-title">
            <strong>Trợ giúp ForgeAI</strong>
            <small>{{ support.tab === 'bot' ? 'Hướng dẫn sử dụng hệ thống' : 'Trò chuyện với quản trị viên' }}</small>
          </div>
          <button class="sw-icon" type="button" aria-label="Thu nhỏ" @click="support.open = false"><span class="material-symbols-outlined">expand_more</span></button>
        </header>
        <nav class="sw-tabs" role="tablist">
          <button role="tab" :aria-selected="support.tab === 'bot'" :class="{ on: support.tab === 'bot' }" @click="switchTab('bot')">
            <span class="material-symbols-outlined">smart_toy</span> Trợ lý hướng dẫn
          </button>
          <button role="tab" :aria-selected="support.tab === 'admin'" :class="{ on: support.tab === 'admin' }" @click="switchTab('admin')">
            <span class="material-symbols-outlined">support_agent</span> Nhắn admin
            <b v-if="support.unread" class="sw-dot">{{ support.unread }}</b>
          </button>
        </nav>

        <!-- bot -->
        <template v-if="support.tab === 'bot'">
          <div ref="bodyEl" class="sw-body">
            <div class="sw-msg bot">
              <p>Chào bạn! Mình hướng dẫn cách dùng ForgeAI: tạo dự án, use case, test case, CSDL, sơ đồ, công việc… Bạn cần làm gì?</p>
            </div>
            <div v-if="!botMsgs.length" class="sw-chips">
              <button v-for="s in suggestions" :key="s" type="button" class="sw-chip" @click="askBot(s)">{{ s }}</button>
            </div>
            <div v-for="(m, i) in botMsgs" :key="i" class="sw-msg" :class="m.role === 'user' ? 'me' : 'bot'">
              <p v-if="m.role === 'user'">{{ m.text }}</p>
              <!-- eslint-disable-next-line vue/no-v-html -- renderBotText đã thoát HTML, chỉ thêm <strong>/<code> -->
              <p v-else v-html="renderBotText(m.text)"></p>
              <div v-if="m.sources?.length" class="sw-sources">
                <button v-for="s in m.sources" :key="s.id" type="button" class="sw-source" @click="openSource(s)">
                  <span class="material-symbols-outlined">open_in_new</span>{{ s.title }}
                </button>
              </div>
              <button v-if="m.handoff" type="button" class="sw-link" @click="handoff(m)">
                <span class="material-symbols-outlined">support_agent</span> Chuyển câu hỏi cho quản trị viên
              </button>
            </div>
            <div v-if="botBusy" class="sw-msg bot"><p class="sw-typing"><i></i><i></i><i></i></p></div>
          </div>
          <footer class="sw-foot">
            <textarea
              ref="botInputEl"
              v-model="botInput"
              rows="1"
              maxlength="1000"
              placeholder="Hỏi cách dùng… (Enter để gửi)"
              aria-label="Câu hỏi cho trợ lý"
              @keydown.enter="onEnter($event, askBot)"
            ></textarea>
            <button class="sw-send" type="button" :disabled="!botInput.trim() || botBusy" aria-label="Gửi" @click="askBot()">
              <span class="material-symbols-outlined">send</span>
            </button>
          </footer>
          <div class="sw-meta">
            <router-link to="/help" @click="support.open = false">Mở trang Trợ giúp</router-link>
            <button v-if="botMsgs.length" type="button" @click="clearBot">Cuộc trò chuyện mới</button>
          </div>
        </template>

        <!-- nhắn admin -->
        <template v-else>
          <div ref="bodyEl" class="sw-body">
            <p v-if="loadingThread && !messages.length" class="sw-muted">Đang tải…</p>
            <div v-else-if="!messages.length" class="sw-empty">
              <span class="material-symbols-outlined">forum</span>
              <p>Gửi câu hỏi, báo lỗi, xin cấp tài khoản hay nâng gói… Quản trị viên sẽ trả lời ngay tại đây và qua thông báo.</p>
            </div>
            <template v-for="m in messages" :key="m.id || m.at">
              <p v-if="m.from === 'system'" class="sw-system">{{ m.body }}</p>
              <div v-else class="sw-msg" :class="m.from === 'user' ? 'me' : 'bot'">
                <small v-if="m.from === 'admin'" class="sw-who" data-no-i18n>{{ m.author?.name || 'Quản trị viên' }}</small>
                <p data-no-i18n>{{ m.body }}</p>
                <time>{{ when(m.at) }}</time>
              </div>
            </template>
            <p v-if="seenByAdmin" class="sw-seen">Đã xem</p>
            <div v-if="adminTyping" class="sw-msg bot"><p class="sw-typing"><i></i><i></i><i></i></p></div>
          </div>
          <footer class="sw-foot">
            <textarea
              ref="draftEl"
              v-model="support.draft"
              rows="2"
              maxlength="4000"
              placeholder="Nhắn cho quản trị viên… (Enter để gửi, Shift+Enter xuống dòng)"
              aria-label="Tin nhắn cho quản trị viên"
              @input="onDraftInput"
              @keydown.enter="onEnter($event, sendToAdmin)"
            ></textarea>
            <button class="sw-send" type="button" :disabled="!support.draft.trim() || sending" aria-label="Gửi" @click="sendToAdmin">
              <span class="material-symbols-outlined">send</span>
            </button>
          </footer>
          <label class="sw-meta sw-ctx">
            <input v-model="withContext" type="checkbox" /> Gửi kèm trang đang mở (giúp admin xử lý nhanh hơn)
          </label>
        </template>
      </section>
    </transition>

    <button
      class="sw-fab"
      type="button"
      :class="{ open: support.open, logo: !support.open }"
      :aria-label="support.open ? 'Đóng trợ giúp' : 'Mở trợ giúp'"
      :title="support.open ? 'Đóng trợ giúp' : 'Trợ giúp & nhắn admin'"
      @click="toggle"
    >
      <span v-if="support.open" class="material-symbols-outlined">close</span>
      <AnimatedLogo v-else :size="64" />
      <b v-if="support.unread && !support.open" class="sw-badge">{{ support.unread > 9 ? '9+' : support.unread }}</b>
    </button>
  </div>
</template>

<style scoped>
.sw-root { position: fixed; right: 20px; bottom: 20px; z-index: 900; display: flex; flex-direction: column; align-items: flex-end; gap: 12px; pointer-events: none; }
.sw-root > * { pointer-events: auto; }
.sw-fab { position: relative; width: 56px; height: 56px; border-radius: 50%; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); box-shadow: var(--shadow-pop); display: grid; place-items: center; cursor: pointer; transition: transform 0.15s ease; }
.sw-fab:hover { transform: translateY(-2px); }
/* đóng: chính logo động của app (không khung tròn), logo chiếm trọn nút */
.sw-fab.logo { width: 64px; height: 64px; padding: 0; border: 0; background: none; box-shadow: none; border-radius: 22%; filter: drop-shadow(0 6px 14px rgb(0 0 0 / 0.22)); }
.sw-fab.logo :deep(.forge-logo) { display: block; }
.sw-fab.logo .sw-badge { top: -2px; right: -2px; }
.sw-fab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.sw-fab.open { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.sw-badge { position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; font-weight: 700; display: grid; place-items: center; border: 2px solid var(--surface); }

.sw-panel { width: 380px; height: min(580px, calc(100vh - 110px)); background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 16px; box-shadow: var(--shadow-pop); display: flex; flex-direction: column; overflow: hidden; }
.sw-head { display: flex; align-items: center; gap: 10px; padding: 12px 12px 10px 14px; border-bottom: 1px solid var(--border); }
.sw-title { flex: 1; display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.sw-title strong { font-size: 14.5px; }
.sw-title small { color: var(--muted); font-size: 12px; }
.sw-icon { border: 0; background: none; color: var(--muted); cursor: pointer; border-radius: var(--radius-sm); padding: 4px; display: grid; }
.sw-icon:hover { background: var(--sunken); color: var(--text); }
.sw-tabs { display: flex; gap: 4px; padding: 8px 10px; border-bottom: 1px solid var(--border); }
.sw-tabs button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 0; background: none; color: var(--muted); font: inherit; font-size: 13px; padding: 7px 8px; border-radius: 10px; cursor: pointer; }
.sw-tabs button .material-symbols-outlined { font-size: 18px; }
.sw-tabs button:hover { background: var(--sunken); color: var(--text); }
.sw-tabs button.on { background: var(--sunken); color: var(--text); font-weight: 600; }
.sw-dot { min-width: 18px; height: 18px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 11px; display: grid; place-items: center; padding: 0 5px; }

.sw-body { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; overscroll-behavior: contain; }
.sw-msg { max-width: 86%; display: flex; flex-direction: column; gap: 6px; }
.sw-msg p { margin: 0; padding: 9px 12px; border-radius: 14px; font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.sw-msg.bot { align-self: flex-start; }
.sw-msg.bot p { background: var(--sunken); border-top-left-radius: 4px; }
.sw-msg.me { align-self: flex-end; align-items: flex-end; }
.sw-msg.me p { background: var(--ink); color: var(--ink-text); border-top-right-radius: 4px; }
.sw-msg :deep(code) { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; background: var(--surface); padding: 0 4px; border-radius: 4px; }
.sw-msg time, .sw-who { font-size: 11px; color: var(--muted); padding: 0 4px; }
.sw-system { align-self: center; font-size: 12px; color: var(--muted); text-align: center; margin: 2px 0; }
.sw-seen { align-self: flex-end; margin: -6px 4px 0; font-size: 11px; color: var(--muted); }
.sw-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.sw-chip { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; padding: 6px 11px; font: inherit; font-size: 12.5px; cursor: pointer; }
.sw-chip:hover { border-color: var(--border-strong); background: var(--sunken); }
.sw-sources { display: flex; flex-wrap: wrap; gap: 6px; }
.sw-source { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 8px; padding: 4px 8px; font: inherit; font-size: 12px; cursor: pointer; }
.sw-source .material-symbols-outlined { font-size: 14px; color: var(--muted); }
.sw-source:hover { border-color: var(--border-strong); }
.sw-link { align-self: flex-start; display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; color: var(--accent); font: inherit; font-size: 12.5px; cursor: pointer; padding: 0 4px; text-decoration: underline; }
.sw-link .material-symbols-outlined { font-size: 16px; }
.sw-empty { margin: auto 0; text-align: center; color: var(--muted); font-size: 13px; padding: 0 12px; }
.sw-empty .material-symbols-outlined { font-size: 34px; }
.sw-muted { color: var(--muted); font-size: 13px; }

.sw-foot { display: flex; gap: 8px; align-items: flex-end; padding: 10px 12px 6px; border-top: 1px solid var(--border); }
.sw-foot textarea { flex: 1; resize: none; max-height: 120px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 12px; padding: 9px 11px; font: inherit; font-size: 13.5px; line-height: 1.4; field-sizing: content; }
.sw-foot textarea:focus { outline: none; border-color: var(--border-strong); }
.sw-send { width: 38px; height: 38px; flex: none; border: 0; border-radius: 50%; background: var(--ink); color: var(--ink-text); display: grid; place-items: center; cursor: pointer; }
.sw-send:disabled { opacity: 0.4; cursor: default; }
.sw-send .material-symbols-outlined { font-size: 18px; }
.sw-meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 0 14px 10px; font-size: 12px; color: var(--muted); }
.sw-meta a, .sw-meta button { color: var(--muted); background: none; border: 0; font: inherit; cursor: pointer; text-decoration: underline; padding: 0; }
.sw-ctx { justify-content: flex-start; cursor: pointer; }

.sw-typing { display: inline-flex; gap: 4px; align-items: center; min-height: 20px; }
.sw-typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--muted); animation: sw-blink 1.2s infinite ease-in-out; }
.sw-typing i:nth-child(2) { animation-delay: 0.15s; }
.sw-typing i:nth-child(3) { animation-delay: 0.3s; }
@keyframes sw-blink { 0%, 80%, 100% { opacity: 0.25; } 40% { opacity: 1; } }

.sw-pop-enter-active, .sw-pop-leave-active { transition: opacity 0.14s ease, transform 0.14s ease; transform-origin: bottom right; }
.sw-pop-enter-from, .sw-pop-leave-to { opacity: 0; transform: translateY(8px) scale(0.98); }

@media (max-width: 520px) {
  .sw-root { right: 12px; bottom: 12px; }
  .sw-panel { position: fixed; inset: 0; width: auto; height: auto; border-radius: 0; border: 0; }
  .sw-fab.open { display: none; } /* toàn màn hình: đóng bằng nút thu nhỏ ở đầu khung, nút tròn không che ô nhập */
}
@media (prefers-reduced-motion: reduce) {
  .sw-pop-enter-active, .sw-pop-leave-active, .sw-fab { transition: none; }
  .sw-typing i { animation: none; opacity: 0.6; }
}
@media print { .sw-root { display: none; } }
</style>
