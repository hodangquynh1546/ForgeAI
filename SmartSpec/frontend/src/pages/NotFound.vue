<script setup>
import { useRoute } from 'vue-router'

const route = useRoute()
const loggedIn = !!localStorage.getItem('accessToken')
</script>

<template>
  <main class="nf">
    <div class="nf-card">
      <p class="nf-code">404</p>
      <h1>Không tìm thấy trang</h1>
      <p class="nf-muted">Đường dẫn <code>{{ route.fullPath }}</code> không tồn tại hoặc đã được đổi.</p>
      <router-link :to="loggedIn ? '/dashboard' : '/login'" class="nf-btn">
        {{ loggedIn ? 'Về danh sách dự án' : 'Đăng nhập' }}
      </router-link>
    </div>
  </main>
</template>

<style scoped>
.nf { min-height: 100vh; display: grid; place-items: center; background: var(--bg); padding: 24px; }
.nf-card { max-width: 440px; text-align: center; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 36px 32px; }
.nf-code { font-size: 44px; font-weight: 700; color: var(--text); margin: 0 0 4px; letter-spacing: -1px; }
h1 { font-size: 18px; margin: 0 0 8px; color: var(--text); }
.nf-muted { color: var(--muted); font-size: 13px; margin: 0 0 20px; word-break: break-all; }
.nf-muted code { background: var(--sunken); padding: 1px 6px; border-radius: 4px; }
.nf-btn { display: inline-block; background: var(--ink); color: var(--ink-text); padding: 8px 16px; border-radius: 8px; font-size: 13px; text-decoration: none; }
</style>
