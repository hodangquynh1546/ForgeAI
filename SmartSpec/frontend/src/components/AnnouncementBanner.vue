<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import axiosClient from '@/utils/axiosClient'

/**
 * Dải băng thông báo chung do quản trị viên đăng (Hệ thống → Thông báo chung). Người dùng đóng được từng thông báo
 * (nhớ trên máy). Tải lại mỗi 10 phút và khi vừa đăng nhập.
 */
const route = useRoute()
const items = ref([])
const KEY = 'forge.dismissedAnnouncements'
const dismissed = ref(new Set(JSON.parse(localStorage.getItem(KEY) || '[]')))
const HIDDEN = /^\/(login|register|forgot-password|reset-password|change-password|verify|oauth|admin)/
const visible = computed(() => !HIDDEN.test(route.path) && !!localStorage.getItem('accessToken'))
const shown = computed(() => (visible.value ? items.value.filter((a) => !dismissed.value.has(a.id)) : []))

async function load() {
  if (!visible.value) return
  try {
    const { data } = await axiosClient.get('/api/system/announcements')
    items.value = data.data
  } catch {
    /* không chặn giao diện */
  }
}
function dismiss(a) {
  const s = new Set(dismissed.value)
  s.add(a.id)
  dismissed.value = s
  localStorage.setItem(KEY, JSON.stringify([...s].slice(-50)))
}
let timer = null
onMounted(() => {
  load()
  timer = setInterval(load, 10 * 60 * 1000)
})
onBeforeUnmount(() => clearInterval(timer))
watch(visible, (v) => v && load())
const ICON = { info: 'campaign', warning: 'warning', success: 'celebration' }
</script>

<template>
  <div v-for="a in shown" :key="a.id" class="ab" :class="a.level" role="status">
    <span class="material-symbols-outlined" aria-hidden="true">{{ ICON[a.level] || 'campaign' }}</span>
    <p data-no-i18n><strong>{{ a.title }}</strong><template v-if="a.body"> · {{ a.body }}</template></p>
    <button type="button" aria-label="Đóng thông báo" @click="dismiss(a)"><span class="material-symbols-outlined">close</span></button>
  </div>
</template>

<style scoped>
.ab { display: flex; align-items: flex-start; gap: 10px; padding: 9px 16px; font-size: 13.5px; line-height: 1.45; border-bottom: 1px solid var(--border); background: var(--sunken); color: var(--text); }
.ab.info { background: var(--accent-soft, var(--sunken)); }
.ab.warning { background: var(--warning-soft); }
.ab.success { background: var(--success-soft); }
.ab > .material-symbols-outlined { font-size: 19px; margin-top: 1px; }
.ab.warning > .material-symbols-outlined { color: var(--warning); }
.ab.success > .material-symbols-outlined { color: var(--success); }
.ab p { flex: 1; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.ab button { border: 0; background: none; color: var(--muted); cursor: pointer; padding: 0; display: grid; }
.ab button:hover { color: var(--text); }
</style>
