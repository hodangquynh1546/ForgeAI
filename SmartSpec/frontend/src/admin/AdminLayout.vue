<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import axiosClient from '@/utils/axiosClient'
import { logout as authLogout } from '@/utils/authGuard'
import PersonalInfor from '@/components/PersonalInfor.vue'
import PreferencesPicker from '@/components/ui/PreferencesPicker.vue'
import { syncPreferences } from '@/utils/preferences'
import '@/work/work.css'
import './admin.css'
import { initials } from './shared'
import { useStickyChain } from '@/utils/stickyStack'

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
  { to: '/admin/projects', icon: 'folder', label: 'Dự án' },
  { to: '/admin/ai', icon: 'smart_toy', label: 'AI và API key' },
  { to: '/admin/logs', icon: 'list_alt', label: 'Nhật ký' },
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
onMounted(() => { loadMe(); syncPreferences() })

async function signOut() {
  await authLogout()
  router.push('/login')
}
</script>

<template>
  <div class="ad-shell">
    <aside class="ad-side">
      <router-link to="/admin" class="ad-brand">
        <img class="ad-brand-mark" src="/logo-mark.png" alt="" width="34" height="34" />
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
