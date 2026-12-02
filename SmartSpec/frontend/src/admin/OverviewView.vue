<script setup>
import { onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'
import AdminPlatformPanel from '@/components/admin/AdminPlatformPanel.vue'
import { ACTION_LABELS, apiError, fmtDateTime, fmtNumber, fromNow } from './shared'

/** Tổng quan: số liệu chính, tình trạng hệ thống, hoạt động gần đây. */
const stats = ref(null)
const trends = ref(null)
const logs = ref(null)
const failure = ref(null)

onMounted(async () => {
  const [s, t, l] = await Promise.allSettled([
    axiosClient.get('/api/admin/dashboard/stats'),
    axiosClient.get('/api/stats/trends'),
    axiosClient.get('/api/logs', { params: { limit: 8 } }),
  ])
  if (s.status === 'fulfilled') stats.value = s.value.data.data
  else failure.value = apiError(s.reason, 'Không tải được số liệu')
  if (t.status === 'fulfilled') trends.value = t.value.data
  logs.value = l.status === 'fulfilled' ? l.value.data?.data?.items ?? [] : []
})

const who = (log) => log.user_id?.name || log.user_id?.email || 'Hệ thống'
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Tổng quan</h1>
      <p>Tình hình hệ thống ForgeAI hôm nay.</p>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <section class="ad-kpis" aria-label="Số liệu chính">
    <router-link to="/admin/users" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">group</span>Người dùng</span>
      <strong>{{ stats ? fmtNumber(stats.users.total) : '…' }}</strong>
      <small v-if="stats">{{ stats.users.admins }} quản trị · {{ stats.users.inactive }} bị khoá</small>
      <small v-if="stats?.users.newLast7Days" class="ad-up">+{{ stats.users.newLast7Days }} trong 7 ngày</small>
    </router-link>
    <router-link to="/admin/projects" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">folder</span>Dự án</span>
      <strong>{{ stats ? fmtNumber(stats.projects.active) : '…' }}</strong>
      <small v-if="stats">{{ stats.projects.trashed }} trong thùng rác</small>
      <small v-if="trends?.projectTrend" :class="{ 'ad-up': trends.projectTrend.type === 'positive' }">{{ trends.projectTrend.value }} (7 ngày)</small>
    </router-link>
    <div class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">description</span>Đặc tả</span>
      <strong>{{ stats ? fmtNumber(stats.usecases) : '…' }}</strong>
      <small v-if="stats">use case · {{ fmtNumber(stats.testcases) }} test case</small>
    </div>
    <router-link to="/admin/ai" class="ad-kpi">
      <span class="label"><span class="material-symbols-outlined">key</span>API key Claude</span>
      <strong>{{ stats ? `${stats.apiKeys.active}/${stats.apiKeys.total}` : '…' }}</strong>
      <small v-if="stats && !stats.apiKeys.active" class="wk-error-line">Chưa có key hoạt động: AI trên máy chủ sẽ lỗi</small>
      <small v-else-if="stats">đang bật</small>
    </router-link>
  </section>

  <AdminPlatformPanel />

  <section class="ad-panel">
    <div class="wk-between">
      <h2>Hoạt động gần đây</h2>
      <router-link to="/admin/logs" class="wk-small">Xem toàn bộ nhật ký</router-link>
    </div>
    <p v-if="logs === null" class="wk-muted">Đang tải…</p>
    <p v-else-if="!logs.length" class="wk-muted wk-small">Chưa có hoạt động nào.</p>
    <ul v-else class="ad-feed">
      <li v-for="log in logs" :key="log._id">
        <time :title="fmtDateTime(log.created_at)">{{ fromNow(log.created_at) }}</time>
        <span><strong>{{ who(log) }}</strong> · {{ ACTION_LABELS[log.action] ?? log.action }}<template v-if="log.details?.message"> — <span class="wk-muted">{{ log.details.message }}</span></template></span>
        <span v-if="log.level !== 'info'" class="ad-pill" :class="log.level === 'error' ? 'bad' : 'warn'">{{ log.level === 'error' ? 'Lỗi' : 'Cảnh báo' }}</span>
      </li>
    </ul>
  </section>
</template>
