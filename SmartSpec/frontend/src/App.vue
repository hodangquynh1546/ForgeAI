
<script setup>
import { onMounted } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import { watch } from 'vue'
import WorkhubLinkModal from '@/components/workhub/WorkhubLinkModal.vue'
import EmailVerifyBanner from '@/components/auth/EmailVerifyBanner.vue'
import AnnouncementBanner from '@/components/AnnouncementBanner.vue'
import GlobalDialog from '@/components/ui/GlobalDialog.vue'
import CommandPalette from '@/components/ui/CommandPalette.vue'
import ShortcutsHelp from '@/components/ui/ShortcutsHelp.vue'
import SupportWidget from '@/components/support/SupportWidget.vue'
import { promptLinkIfNeeded, workhub } from '@/composables/useWorkhub'
import { initSocketConnection } from '@/utils/socket'
const route = useRoute()
const AUTH_PATH = /^\/(login|register|forgot-password|reset-password|change-password|verify|oauth|admin)/
// Sau khi đăng nhập SmartSpec: nếu chưa liên kết WorkHub thì yêu cầu đăng nhập/đăng ký WorkHub
watch(
  () => route.fullPath,
  () => {
    if (localStorage.getItem('accessToken')) initSocketConnection() // vừa đăng nhập: realtime nhận đúng tài khoản
    const wanted = () => !!localStorage.getItem('accessToken') && !AUTH_PATH.test(route.path)
    if (wanted()) promptLinkIfNeeded(wanted)
    else workhub.modalOpen = false
  },
  { immediate: true },
)
// Khi app được mount (chạy lần đầu tiên)
onMounted(() => {
  const userId = localStorage.getItem('userId')
  if (userId) {
    initSocketConnection()
  }
})
</script>

<template>
  <EmailVerifyBanner />
  <AnnouncementBanner />
  <RouterView />
  <WorkhubLinkModal />
  <GlobalDialog />
  <template v-if="!/^\/(login|register|forgot-password|reset-password|change-password|verify|oauth)/.test(route.path)">
    <CommandPalette />
    <ShortcutsHelp />
    <SupportWidget />
  </template>
</template>

 