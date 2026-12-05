<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import axiosClient from '@/utils/axiosClient'
import { logout as authLogout } from '@/utils/authGuard'
import PersonalInfor from '@/components/PersonalInfor.vue'
import PageBackdrop from '@/components/PageBackdrop.vue'
import PreferencesPicker from '@/components/ui/PreferencesPicker.vue'
import { syncPreferences } from '@/utils/preferences'
import '@/work/work.css'
import './admin.css'
import { initials } from './shared'
import AnimatedLogo from '@/components/AnimatedLogo.vue'
import { useStickyChain } from '@/utils/stickyStack'
import { socket } from '@/utils/socket'
import { adminSupport } from './supportState'

/** Khung trang quản trị: thanh bên (các mục quản trị, tài khoản) và nội dung từng mục. */

// tiêu đề trang, thanh công cụ (bộ lọc) và thanh chọn hàng loạt đứng yên khi cuộn danh sách
const mainEl = ref(null)
useStickyChain(mainEl, ':scope > .ad-page-head, :scope > .ad-toolbar, :scope > .ad-bulk')
const router = useRouter()
const me = ref(null)
const showProfile = ref(false)
const backend = import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000'

const NAV = [
  { to: '/admin', icon: 'space_dashboard', label: 'Tổng quan', exact: true },
  { to: '/admin/users', icon: 'group', label: 'Người dùng' },
  { to: '/admin/plans', icon: 'workspace_premium', label: 'Gói tài khoản' },
  { to: '/admin/projects', icon: 'folder', label: 'Dự án' },
  { to: '/admin/ai', icon: 'smart_toy', label: 'AI và API key' },
  { to: '/admin/logs', icon: 'list_alt', label: 'Nhật ký' },
  { to: '/admin/support', icon: 'support_agent', label: 'Hỗ trợ', badge: true },
  { to: '/admin/system', icon: 'monitor_heart', label: 'Hệ thống' },
]

const avatar = computed(() => {
  const u = me.value?.avatar_url
  if (!u) return null
  return u.startsWith('http') ? u : `${backend}${u}`
})
const avatarBroken = ref(false)

async function loadMe() {
  try {
    const { data } = await axiosClient.get('/api/auth/me')
    me.value = data?.data ?? data
    avatarBroken.value = false
  } catch {
    /* axiosClient tự xử lý phiên hết hạn */
  }
}
// huy hiệu "Hỗ trợ khách hàng": số cuộc trò chuyện có tin chưa đọc, cập nhật khi có tin mới
async function loadSupport() {
  try {
    const { data } = await axiosClient.get('/api/support/admin/summary')
    adminSupport.unread = data.data.unreadThreads
  } catch {
    /* bỏ qua */
  }
}
function onSupportMessage(p) {
  if (p?.message?.from === 'user' && !router.currentRoute.value.path.startsWith('/admin/support')) loadSupport()
}
onMounted(() => {
  loadMe()
  syncPreferences()
  loadSupport()
  socket.on('support:message', onSupportMessage)
  socket.on('connect', loadSupport)
})
onBeforeUnmount(() => {
  socket.off('support:message', onSupportMessage)
  socket.off('connect', loadSupport)
})

async function signOut() {
  await authLogout()
  router.push('/login')
}
</script>

<template>
  <div class="ad-shell">
    <PageBackdrop />
    <aside class="ad-side">
      <router-link to="/admin" class="ad-brand">
        <AnimatedLogo class="ad-brand-mark" :size="34" />
        <span><strong>ForgeAI</strong><small>Quản trị hệ thống</small></span>
      </router-link>

      <nav class="ad-nav" aria-label="Mục quản trị">
        <router-link
          v-for="n in NAV"
          :key="n.to"
          :to="n.to"
          :class="{ active: !n.exact && $route.path.startsWith(n.to) }"
        >
          <span class="material-symbols-outlined" aria-hidden="true">{{ n.icon }}</span>{{ n.label }}
          <b v-if="n.badge && adminSupport.unread" class="ad-nav-badge" :aria-label="`${adminSupport.unread} cuộc trò chuyện chưa đọc`">{{ adminSupport.unread }}</b>
        </router-link>
      </nav>

      <div class="ad-side-foot">
        <div class="ad-me">
          <span class="ad-avatar">
            <img v-if="avatar && !avatarBroken" :src="avatar" alt="" @error="avatarBroken = true" />
            <template v-else>{{ initials(me?.name, me?.email) }}</template>
          </span>
          <div>
            <strong>{{ me?.name || 'Quản trị viên' }}</strong>
            <small>{{ me?.email }}</small>
          </div>
        </div>
        <PreferencesPicker compact class="ad-prefs" />
        <div class="ad-side-actions">
          <button type="button" @click="showProfile = true"><span class="material-symbols-outlined">person</span><span>Tài khoản và mật khẩu</span></button>
          <button type="button" @click="signOut"><span class="material-symbols-outlined">logout</span><span>Đăng xuất</span></button>
        </div>
      </div>
    </aside>

    <main ref="mainEl" class="ad-main">
      <router-view />
    </main>

    <PersonalInfor v-if="showProfile && me" :user="me" @close="showProfile = false; loadMe()" @avatar-updated="loadMe" />
  </div>
</template>
