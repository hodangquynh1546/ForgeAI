<script setup>
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import axiosClient from '@/utils/axiosClient'
import AuthShell from '@/components/auth/AuthShell.vue'

// Duyệt đăng nhập thiết bị (ForgeAI Agent trên VS Code): extension hiện mã ABCD-EFGH và mở trang này; người dùng xác
// nhận đúng mã đang thấy trong VS Code. Thiết bị chỉ nhận token sau khi được duyệt (token ngắn hạn, thu hồi được).
const route = useRoute()
const code = ref(typeof route.query.code === 'string' ? route.query.code : '')
const info = ref(null)
const state = ref('enter') // enter | confirm | approved | denied
const error = ref('')
const loading = ref(false)

async function lookup() {
  if (!code.value.trim()) return
  loading.value = true
  error.value = ''
  try {
    const { data } = await axiosClient.get(`/api/devices/code/${encodeURIComponent(code.value.trim())}`)
    info.value = data.data
    state.value = 'confirm'
  } catch (e) {
    error.value = e.response?.data?.message || 'Không tìm thấy mã'
  } finally {
    loading.value = false
  }
}

async function decide(approve) {
  loading.value = true
  error.value = ''
  try {
    await axiosClient.post(approve ? '/api/devices/approve' : '/api/devices/deny', { userCode: info.value.userCode })
    state.value = approve ? 'approved' : 'denied'
  } catch (e) {
    error.value = e.response?.data?.message || 'Không thực hiện được'
  } finally {
    loading.value = false
  }
}

onMounted(() => { if (code.value) lookup() })
</script>

<template>
  <AuthShell title="Đăng nhập thiết bị" subtitle="Cho phép ForgeAI Agent trên VS Code dùng tài khoản của bạn.">
    <form v-if="state === 'enter'" class="auth-form" @submit.prevent="lookup">
      <label class="auth-field">
        <span>Mã hiển thị trong VS Code</span>
        <input v-model="code" placeholder="ABCD-EFGH" autocomplete="off" autofocus />
      </label>
      <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
      <button class="auth-btn" type="submit" :disabled="loading || !code.trim()">{{ loading ? 'Đang kiểm tra…' : 'Tiếp tục' }}</button>
    </form>

    <div v-else-if="state === 'confirm'" class="auth-form">
      <p class="auth-muted">Thiết bị <strong>{{ info.deviceName }}</strong><template v-if="info.platform"> ({{ info.platform }})</template> xin đăng nhập với mã</p>
      <p class="device-code">{{ info.userCode }}</p>
      <p class="auth-muted">Chỉ đồng ý nếu mã này trùng với mã đang hiện trong VS Code của bạn. Thiết bị sẽ chạy AI agent bằng hạn mức AI của bạn; bạn có thể thu hồi bất cứ lúc nào.</p>
      <p v-if="error" class="auth-error" role="alert">{{ error }}</p>
      <button class="auth-btn" type="button" :disabled="loading" @click="decide(true)">Đồng ý</button>
      <button class="auth-btn secondary" type="button" :disabled="loading" @click="decide(false)">Từ chối</button>
    </div>

    <div v-else class="auth-form">
      <p v-if="state === 'approved'">Đã cho phép. Quay lại VS Code, thiết bị sẽ tự đăng nhập trong vài giây.</p>
      <p v-else>Đã từ chối. Thiết bị không được cấp quyền.</p>
    </div>
  </AuthShell>
</template>

<style scoped>
.device-code { font-family: var(--font-mono, monospace); font-size: 1.6rem; letter-spacing: 0.15em; text-align: center; margin: 4px 0; }
</style>
