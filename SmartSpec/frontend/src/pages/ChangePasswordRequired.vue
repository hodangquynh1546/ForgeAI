<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import AuthShell from '@/components/auth/AuthShell.vue'

// Lần đăng nhập đầu với mật khẩu tạm do Admin cấp (hoặc sau khi Admin đặt lại): token chỉ dùng được để đổi mật khẩu,
// mọi API khác trả 403 PASSWORD_CHANGE_REQUIRED. Đổi xong backend trả cặp token mới dùng được cho cả hệ thống.
const route = useRoute()
const router = useRouter()
const toast = useToast()

const current = ref('')
const password = ref('')
const confirm = ref('')
const loading = ref(false)
const error = ref('')
const mismatch = computed(() => confirm.value !== '' && confirm.value !== password.value)
const canSubmit = computed(() => current.value && password.value.length >= 8 && password.value === confirm.value && !loading.value)

async function submit() {
  if (!canSubmit.value) return
  loading.value = true
  error.value = ''
  try {
    const { data: res } = await axiosClient.post('/api/auth/change-password', { currentPassword: current.value, newPassword: password.value })
    const data = res?.data ?? {}
    localStorage.setItem('accessToken', data.accessToken)
    localStorage.setItem('refreshToken', data.refreshToken)
    toast.success('Đã đổi mật khẩu')
    let admin = false
    try { admin = JSON.parse(atob(data.accessToken.split('.')[1])).system_role === 'ADMIN' } catch { /* not readable */ }
    const next = typeof route.query.next === 'string' && route.query.next.startsWith('/') ? route.query.next : null
    router.replace(next || (admin ? '/admin' : '/dashboard'))
  } catch (e) {
    error.value = e.response?.data?.message || 'Không đổi được mật khẩu, hãy thử lại'
  } finally {
    loading.value = false
  }
}

async function signOut() {
  const refreshToken = localStorage.getItem('refreshToken')
  if (refreshToken) await axiosClient.post('/api/auth/logout', { refresh_token: refreshToken }).catch(() => undefined)
  localStorage.removeItem('accessToken')
  localStorage.removeItem('refreshToken')
  router.replace('/login')
}
</script>

<template>
  <AuthShell title="Đổi mật khẩu" subtitle="Tài khoản của bạn đang dùng mật khẩu tạm. Hãy đặt mật khẩu mới để tiếp tục.">
    <form class="auth-form" @submit.prevent="submit">
      <label class="auth-field">
        <span>Mật khẩu tạm (hiện tại)</span>
        <input v-model="current" type="password" autocomplete="current-password" autofocus />
      </label>
      <label class="auth-field">
        <span>Mật khẩu mới</span>
        <input v-model="password" type="password" autocomplete="new-password" placeholder="Tối thiểu 8 ký tự" />
      </label>
      <label class="auth-field" :class="{ invalid: mismatch }">
        <span>Xác nhận mật khẩu mới</span>
        <input v-model="confirm" type="password" autocomplete="new-password" />
        <span v-if="mismatch" class="auth-field-error">Mật khẩu xác nhận không khớp</span>
      </label>
      <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
      <button class="auth-btn" type="submit" :disabled="!canSubmit">{{ loading ? 'Đang lưu…' : 'Đổi mật khẩu' }}</button>
    </form>
    <template #footer><a href="#" @click.prevent="signOut">Đăng xuất</a></template>
  </AuthShell>
</template>
