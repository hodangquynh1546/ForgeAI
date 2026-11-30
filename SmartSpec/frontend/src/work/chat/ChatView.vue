<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { onRealtime } from '../realtime'
import { timeAgo, typingLabel } from './typing'
import MessagePane from './MessagePane.vue'
import WkAvatar from '../WkAvatar.vue'

/**
 * Tab "Trao đổi": mọi cuộc trò chuyện của người dùng (kênh dự án, team, nhóm, tin nhắn riêng) — chép từ WorkHub
 * pages/chat/ChatPage.tsx. Mở tab mà chưa chọn cuộc nào thì vào kênh của dự án đang xem.
 */
const route = useRoute()
const router = useRouter()
const { ssId, whId, me } = useWork()
const base = computed(() => `/project/${ssId.value}/work/chat`)
const conversationId = computed(() => route.params.conversationId || null)

const SECTIONS = [
  { kind: 'PROJECT', title: 'Dự án' },
  { kind: 'TEAM', title: 'Team' },
  { kind: 'GROUP', title: 'Nhóm' },
  { kind: 'DIRECT', title: 'Tin nhắn trực tiếp' },
]
const { data, error, reload } = useResource('/api/chat/conversations')
const selected = computed(() => data.value?.find((c) => c.id === conversationId.value) ?? null)
const openError = ref(null)

// Chưa chọn cuộc nào: bảo đảm kênh dự án tồn tại rồi mở nó.
watch(
  [conversationId, whId],
  async ([cid, pid]) => {
    if (cid || !pid) return
    try {
      const c = await wh(`/api/chat/projects/${pid}`, { method: 'POST' })
      router.replace(`${base.value}/${c.id}`)
      reload()
    } catch (e) {
      openError.value = errorMessage(e)
    }
  },
  { immediate: true },
)

// Ai đang nhập ở đâu (hội thoại -> người -> tên + hạn 4 giây); danh sách theo lưu lượng tin nhắn.
const typing = ref({})
const online = ref(new Set())
let offs = []
let refreshTimer = null
let typingTimer = null
let presenceTimer = null
const refresh = () => {
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(reload, 300)
}
onMounted(() => {
  offs = [
    onRealtime('chat.typing', (f) => {
      if (f.userId === me.value?.id) return
      typing.value = { ...typing.value, [f.conversationId]: { ...typing.value[f.conversationId], [f.userId]: { name: String(f.name ?? ''), until: Date.now() + 4000 } } }
    }),
    onRealtime('chat.message', (f) => {
      const sender = f.message?.sender?.id
      if (sender && typing.value[f.conversationId]?.[sender]) {
        const next = { ...typing.value[f.conversationId] }
        delete next[sender]
        typing.value = { ...typing.value, [f.conversationId]: next }
      }
      refresh()
    }),
    onRealtime('chat.message.deleted', refresh),
    onRealtime('chat.read', refresh),
    onRealtime('reconnected', refresh),
  ]
  typingTimer = setInterval(() => {
    const now = Date.now()
    typing.value = Object.fromEntries(Object.entries(typing.value).map(([c, m]) => [c, Object.fromEntries(Object.entries(m).filter(([, x]) => x.until >= now))]))
  }, 1000)
})
onBeforeUnmount(() => {
  offs.forEach((off) => off())
  clearTimeout(refreshTimer)
  clearInterval(typingTimer)
  clearInterval(presenceTimer)
})
const typingIn = (c) => Object.values(typing.value[c.id] ?? {}).map((x) => x.name)

// Trạng thái trực tuyến của người trong tin nhắn riêng (30 giây/lần).
const others = computed(() => (data.value ?? []).flatMap((c) => (c.other ? [c.other.id] : [])).join(','))
async function pollPresence() {
  if (!others.value) return
  try {
    online.value = new Set((await wh(`/api/presence?userIds=${others.value}`)).online)
  } catch {
    // bỏ qua
  }
}
watch(others, () => {
  clearInterval(presenceTimer)
  pollPresence()
  presenceTimer = setInterval(pollPresence, 30_000)
})

// Tìm trong tin nhắn
const q = ref('')
const hits = ref(null)
let searchTimer = null
watch(q, (v) => {
  clearTimeout(searchTimer)
  const term = v.trim()
  if (term.length < 2) return void (hits.value = null)
  searchTimer = setTimeout(async () => {
    try {
      hits.value = await wh(`/api/chat/search?q=${encodeURIComponent(term)}`)
    } catch {
      hits.value = []
    }
  }, 350)
})
function openHit(h) {
  q.value = ''
  router.push(`${base.value}/${h.message.conversationId}`)
}

// Tin nhắn mới / tạo nhóm
const creating = ref(null) // 'direct' | 'group' | null
const { data: workspaces } = useResource(computed(() => (creating.value ? '/api/workspaces' : null)))
const pick = reactive({ workspaceId: '', title: '', picked: [], email: '', found: null, error: null, busy: false })
const wsId = computed(() => pick.workspaceId || workspaces.value?.[0]?.id || '')
const { data: wsMembers } = useResource(computed(() => (creating.value && wsId.value ? `/api/workspaces/${wsId.value}/members` : null)))
const people = computed(() => (wsMembers.value ?? []).filter((m) => m.userId !== me.value?.id))
function openCreate(mode) {
  creating.value = creating.value === mode ? null : mode
  Object.assign(pick, { title: '', picked: [], email: '', found: null, error: null })
}
async function start(path, body) {
  pick.error = null
  try {
    const c = await wh(path, { method: 'POST', body })
    creating.value = null
    reload()
    router.push(`${base.value}/${c.id}`)
  } catch (e) {
    pick.error = errorMessage(e)
  }
}
async function findByEmail() {
  pick.busy = true
  pick.error = null
  pick.found = null
  try {
    pick.found = await wh(`/api/chat/find-person?email=${encodeURIComponent(pick.email.trim())}`)
  } catch (e) {
    pick.error = errorMessage(e)
  } finally {
    pick.busy = false
  }
}
function togglePicked(id, on) {
  pick.picked = on ? [...pick.picked, id] : pick.picked.filter((x) => x !== id)
}
</script>

<template>
  <div class="chat" :class="{ 'chat-open': conversationId }">
    <aside class="chat-side card">
      <div class="chat-side-head">
        <h2>Trò chuyện</h2>
        <div class="wk-row">
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="openCreate('direct')">Tin nhắn mới</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="openCreate('group')">Tạo nhóm</button>
        </div>
      </div>

      <div v-if="creating" class="wk-stack chat-new">
        <form v-if="creating === 'direct'" class="wk-stack" @submit.prevent="findByEmail">
          <label class="wk-field"><span>Tìm người theo email</span><input v-model="pick.email" type="text" inputmode="email" required placeholder="ten@congty.com" /></label>
          <div><button type="submit" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="pick.busy || !pick.email.trim()">Tìm</button></div>
          <div v-if="pick.found" class="wk-between">
            <span class="wk-row"><WkAvatar :user="pick.found" /> {{ pick.found.fullName }}</span>
            <button type="button" class="wk-btn wk-btn-small" @click="start('/api/chat/direct', { userId: pick.found.id })">Nhắn tin</button>
          </div>
        </form>
        <label class="wk-field">
          <span>{{ creating === 'direct' ? 'Hoặc chọn người trong workspace' : 'Workspace' }}</span>
          <select :value="wsId" @change="pick.workspaceId = $event.target.value"><option v-for="w in workspaces ?? []" :key="w.id" :value="w.id">{{ w.name }}</option></select>
        </label>
        <label v-if="creating === 'group'" class="wk-field"><span>Tên nhóm</span><input v-model="pick.title" type="text" maxlength="100" /></label>
        <div v-for="m in people" :key="m.userId" class="wk-between">
          <label v-if="creating === 'group'" class="wk-check" style="color: var(--text)">
            <input type="checkbox" :checked="pick.picked.includes(m.userId)" @change="togglePicked(m.userId, $event.target.checked)" /> {{ m.fullName }}
          </label>
          <template v-else>
            <span class="wk-row"><WkAvatar :user="m" /> {{ m.fullName }}</span>
            <button type="button" class="wk-btn wk-btn-small" @click="start('/api/chat/direct', { userId: m.userId })">Nhắn tin</button>
          </template>
        </div>
        <p v-if="!people.length" class="wk-muted wk-small">Workspace này chưa có ai khác.</p>
        <p v-if="pick.error" class="wk-error-line">{{ pick.error }}</p>
        <div class="wk-row">
          <button v-if="creating === 'group'" type="button" class="wk-btn wk-btn-small" :disabled="!pick.title.trim() || !pick.picked.length" @click="start('/api/chat/groups', { workspaceId: wsId, title: pick.title, memberIds: pick.picked })">Tạo nhóm</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="creating = null">Đóng</button>
        </div>
      </div>

      <div class="chat-search">
        <input v-model="q" type="search" placeholder="Tìm trong tin nhắn…" aria-label="Tìm tin nhắn" />
        <ul v-if="hits" class="chat-hits" style="list-style: none; padding: 0; margin: 4px 0 0">
          <li v-if="!hits.length" class="wk-muted wk-small">Không tìm thấy tin nhắn nào.</li>
          <li v-for="h in hits" :key="h.message.id">
            <button type="button" class="chat-hit" @click="openHit(h)">
              <span class="wk-small wk-muted">{{ h.conversationTitle }} · {{ h.message.sender?.fullName }} · {{ timeAgo(h.message.createdAt) }}</span>
              <span>{{ h.message.body }}</span>
            </button>
          </li>
        </ul>
      </div>
      <p v-if="error || openError" class="wk-error-line">{{ error || openError }}</p>
      <p v-if="!data && !error" class="wk-muted">Đang tải…</p>
      <p v-if="data?.length === 0" class="wk-muted wk-small">Bạn chưa có cuộc trò chuyện nào.</p>
      <nav aria-label="Cuộc trò chuyện" class="chat-list">
        <template v-for="section in SECTIONS" :key="section.kind">
          <div v-if="(data ?? []).some((c) => c.kind === section.kind)">
            <h3 class="chat-section">{{ section.title }}</h3>
            <router-link v-for="c in data.filter((x) => x.kind === section.kind)" :key="c.id" :to="`${base}/${c.id}`" class="chat-item" :class="{ on: c.id === conversationId }">
              <span v-if="c.other" class="presence-wrap">
                <WkAvatar :user="c.other" />
                <span class="presence" :class="{ online: online.has(c.other.id) }" :title="online.has(c.other.id) ? 'Đang trực tuyến' : 'Ngoại tuyến'" />
              </span>
              <span v-else class="chat-hash" aria-hidden="true">{{ c.kind === 'PROJECT' ? '#' : c.kind === 'TEAM' ? '◆' : '●' }}</span>
              <span class="chat-item-main">
                <span class="chat-item-title">{{ c.title }}</span>
                <span v-if="typingIn(c).length" class="chat-item-last wk-small typing-inline" aria-live="polite">
                  <span class="typing-dots" aria-hidden="true"><i /><i /><i /></span>{{ typingLabel(typingIn(c)) }}
                </span>
                <span v-else class="chat-item-last wk-muted wk-small">{{ c.last ? `${c.last.senderName ? `${c.last.senderName}: ` : ''}${c.last.snippet}` : 'Chưa có tin nhắn' }}</span>
              </span>
              <span class="chat-item-meta">
                <span v-if="c.lastMessageAt" class="wk-muted wk-small">{{ timeAgo(c.lastMessageAt) }}</span>
                <span v-if="c.unread > 0" class="badge-count">{{ c.unread > 99 ? '99+' : c.unread }}</span>
              </span>
            </router-link>
          </div>
        </template>
      </nav>
    </aside>

    <section class="chat-main card">
      <MessagePane v-if="conversationId && selected" :key="selected.id" :conversation="selected" :online="selected.other ? online.has(selected.other.id) : null" @back="router.push(base)" @changed="reload" />
      <div v-else-if="conversationId && data" class="empty-state">
        <h2>Không tìm thấy cuộc trò chuyện</h2>
        <p class="wk-muted">Nó không tồn tại hoặc bạn không còn trong đó.</p>
      </div>
      <div v-else class="empty-state"><p class="wk-muted">Đang mở kênh của dự án…</p></div>
    </section>
  </div>
</template>
