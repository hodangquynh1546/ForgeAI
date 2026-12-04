<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { socket } from '@/utils/socket'
import { getMyInvitations } from '@/api/share'
import { loadInbox, markAllRead, markRead, SOURCE_LABELS, targetOf } from '@/work/inbox'
import { onRealtime, startRealtime } from '@/work/realtime'
import { timeAgo } from '@/work/chat/typing'

/**
 * Chuông thông báo duy nhất của ứng dụng: thông báo Đặc tả + Công việc + lời mời dự án đang chờ.
 * `invitations` (tuỳ chọn): trang chủ truyền lời mời của nó vào để chấp nhận/từ chối ngay trong chuông;
 * ở trang khác chuông tự đếm lời mời và dẫn về trang chủ.
 */
const props = defineProps({ invitations: { type: Array, default: null } })
const emit = defineEmits(['accept-invite', 'reject-invite'])
const router = useRouter()

const open = ref(false)
const inbox = ref(null)
const ownInvites = ref([])
const invites = computed(() => props.invitations ?? ownInvites.value)
const count = computed(() => (inbox.value?.unread ?? 0) + invites.value.length)
const latest = computed(() => (inbox.value?.items ?? []).slice(0, 8))
const root = ref(null)

let timer = null
async function reload() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    inbox.value = await loadInbox({ size: 10 })
    if (!props.invitations) {
      ownInvites.value = await getMyInvitations()
        .then((r) => r.data?.data ?? [])
        .catch(() => [])
    }
  }, 600)
}

async function choose(item) {
  open.value = false
  markRead(item).then(reload).catch(() => {})
  const to = await targetOf(item)
  if (to) router.push(to)
}
async function readAll() {
  await markAllRead(inbox.value?.items ?? [])
  reload()
}
function seeAll() {
  open.value = false
  router.push('/notifications')
}
function outside(e) {
  if (open.value && root.value && !root.value.contains(e.target)) open.value = false
}

let offWork = null
const onSpec = () => reload()
onMounted(() => {
  reload()
  startRealtime()
  offWork = onRealtime('notification', reload)
  socket.on('notification', onSpec)
  document.addEventListener('click', outside)
})
onBeforeUnmount(() => {
  clearTimeout(timer)
  offWork?.()
  socket.off('notification', onSpec)
  document.removeEventListener('click', outside)
})
defineExpose({ reload })
</script>

<template>
  <div ref="root" class="nb">
    <button type="button" class="nb-btn" :aria-label="`Thông báo${count ? ` (${count} mới)` : ''}`" @click="open = !open">
      <span class="material-symbols-outlined">notifications</span>
      <span v-if="count > 0" class="nb-badge">{{ count > 99 ? '99+' : count }}</span>
    </button>

    <div v-if="open" class="nb-panel" role="dialog" aria-label="Thông báo">
      <div class="nb-head">
        <strong>Thông báo</strong>
        <button v-if="inbox?.unread" type="button" class="nb-link" @click="readAll">Đánh dấu đã đọc</button>
      </div>

      <template v-if="invites.length">
        <div class="nb-section">Lời mời tham gia dự án</div>
        <template v-if="invitations">
          <div v-for="inv in invitations" :key="inv.id" class="nb-item nb-invite">
            <span class="nb-title">{{ inv.invitedBy }} mời bạn vào <strong>{{ inv.projectName }}</strong> ({{ ({ owner: 'chủ dự án', editor: 'người chỉnh sửa', viewer: 'người xem' })[inv.role] || inv.role }})</span>
            <span class="nb-actions">
              <button type="button" class="nb-btn-sm nb-primary" @click="emit('accept-invite', inv)">Chấp nhận</button>
              <button type="button" class="nb-btn-sm" @click="emit('reject-invite', inv)">Từ chối</button>
            </span>
          </div>
        </template>
        <button v-else type="button" class="nb-item" @click="(open = false), router.push('/dashboard')">
          <span class="nb-title">Bạn có {{ invites.length }} lời mời đang chờ</span>
          <span class="nb-meta">Mở trang chủ để trả lời</span>
        </button>
      </template>

      <div class="nb-section">Mới nhất</div>
      <p v-if="!inbox" class="nb-empty">Đang tải…</p>
      <p v-else-if="!latest.length" class="nb-empty">Chưa có thông báo nào.</p>
      <button v-for="n in latest" :key="n.key" type="button" class="nb-item" :class="{ unread: !n.read }" @click="choose(n)">
        <span class="nb-title">{{ n.title }}</span>
        <span v-if="n.body" class="nb-body">{{ n.body }}</span>
        <span class="nb-meta">
          <span class="nb-tag">{{ SOURCE_LABELS[n.source] }}</span>
          <span v-if="n.alert" class="nb-tag">Cảnh báo</span>
          {{ timeAgo(n.createdAt) }}
        </span>
      </button>
      <p v-for="(msg, src) in inbox?.errors ?? {}" :key="src" class="nb-empty">{{ msg }}</p>

      <button type="button" class="nb-foot" @click="seeAll">Xem tất cả và cách nhận thông báo</button>
    </div>
  </div>
</template>

<style scoped>
.nb { position: relative; }
.nb-btn {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 36px; height: 36px; border-radius: var(--radius, 8px); border: 1px solid var(--border);
  background: var(--surface); color: var(--text); cursor: pointer;
}
.nb-btn:hover { background: var(--sunken); }
.nb-badge {
  position: absolute; top: -5px; right: -5px; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 9px; background: var(--ink); color: var(--ink-text); font-size: 11px; line-height: 18px; text-align: center;
}
.nb-panel {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 60; width: min(380px, calc(100vw - 32px));
  max-height: min(560px, calc(100vh - 90px)); overflow-y: auto;
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius, 8px);
  box-shadow: var(--shadow-pop); text-align: left;
}
.nb-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 12px; border-bottom: 1px solid var(--border); }
.nb-section { padding: 8px 12px 4px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
.nb-item {
  display: flex; flex-direction: column; gap: 2px; width: 100%; padding: 8px 12px; border: 0; border-left: 3px solid transparent;
  background: none; color: var(--text); font: inherit; text-align: left; cursor: pointer;
}
.nb-item:hover { background: var(--sunken); }
.nb-item.unread { border-left-color: var(--ink); }
.nb-invite { cursor: default; }
.nb-title { font-size: 13px; }
.nb-item.unread .nb-title { font-weight: 600; }
.nb-body { font-size: 12px; color: var(--muted); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.nb-meta { display: flex; gap: 6px; align-items: center; font-size: 11px; color: var(--muted); }
.nb-tag { border: 1px solid var(--border); border-radius: 4px; padding: 0 4px; }
.nb-actions { display: flex; gap: 6px; margin-top: 4px; }
.nb-btn-sm { height: 26px; padding: 0 10px; font-size: 12px; border-radius: 6px; border: 1px solid var(--border); background: var(--surface); color: var(--text); cursor: pointer; }
.nb-primary { background: var(--ink); border-color: var(--ink); color: var(--ink-text); }
.nb-link { border: 0; background: none; color: var(--muted); font-size: 12px; cursor: pointer; text-decoration: underline; }
.nb-empty { padding: 6px 12px; font-size: 12px; color: var(--muted); margin: 0; }
.nb-foot { display: block; width: 100%; padding: 10px 12px; border: 0; border-top: 1px solid var(--border); background: none; color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
.nb-foot:hover { background: var(--sunken); }
</style>
