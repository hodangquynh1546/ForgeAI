<script setup>
import { appConfirm } from '@/utils/dialog'
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'

/**
 * Kho GitHub của dự án (`/api/github/projects/:id`): AI coding agent đẩy nhánh và mở PR ở đây, CI của kho gửi kết quả
 * test về. Chủ dự án cài GitHub App (chọn kho trên GitHub), rồi chọn một kho để liên kết. GitHub chuyển về
 * `…/work/settings?github=installed` sau khi cài.
 */
const { ssId } = useWork()
const route = useRoute()

const status = ref(null)
const repos = ref(null)
const error = ref(null)
const busy = ref(false)
const choice = ref('')
const justInstalled = route.query.github === 'installed'

const msg = (e, fb) => e?.response?.data?.message ?? fb
async function load() {
  try {
    const { data } = await axiosClient.get(`/api/github/projects/${ssId.value}`)
    status.value = data?.data ?? null
    if (status.value?.enabled && status.value.installations?.length && !status.value.repo) loadRepos()
  } catch (e) {
    error.value = msg(e, 'Không đọc được trạng thái GitHub')
  }
}
async function loadRepos() {
  try {
    const { data } = await axiosClient.get(`/api/github/projects/${ssId.value}/repos`)
    repos.value = data?.data ?? []
  } catch (e) {
    repos.value = []
    error.value = e?.response?.status === 403 ? 'Chỉ chủ dự án mới chọn được kho.' : msg(e, 'Không đọc được danh sách kho')
  }
}
onMounted(load)

async function install() {
  busy.value = true
  error.value = null
  try {
    const { data } = await axiosClient.get(`/api/github/projects/${ssId.value}/install-url`)
    window.location.href = data.data.url
  } catch (e) {
    error.value = e?.response?.status === 403 ? 'Chỉ chủ dự án mới cài được GitHub App.' : msg(e, 'Không lấy được liên kết cài đặt')
    busy.value = false
  }
}
async function link() {
  busy.value = true
  error.value = null
  try {
    await axiosClient.put(`/api/github/projects/${ssId.value}/repo`, { fullName: choice.value })
    await load()
  } catch (e) {
    error.value = msg(e, 'Không liên kết được kho')
  } finally {
    busy.value = false
  }
}
async function unlink() {
  if (!await appConfirm('Bỏ liên kết kho? Lượt chạy AI mới sẽ không giao được tới khi liên kết lại.')) return
  busy.value = true
  try {
    await axiosClient.delete(`/api/github/projects/${ssId.value}/repo`)
    status.value.repo = null
    loadRepos()
  } catch (e) {
    error.value = msg(e, 'Không bỏ liên kết được')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="wk-card wk-stack">
    <h2>Kho GitHub</h2>
    <p class="wk-small wk-muted wk-prewrap">AI coding agent đẩy nhánh và mở pull request vào kho này; kết quả CI (GitHub Actions) của kho được đọc về để khớp với test case.</p>
    <p v-if="justInstalled" class="wk-small">Đã cài GitHub App. Chọn kho để liên kết.</p>
    <p v-if="status === null && !error" class="wk-muted wk-small">Đang tải…</p>
    <template v-else-if="status">
      <p v-if="!status.enabled" class="wk-small wk-muted">
        Hệ thống chưa cấu hình GitHub App (GITHUB_APP_ID, GITHUB_APP_SLUG, GITHUB_APP_PRIVATE_KEY, GITHUB_WEBHOOK_SECRET). Quản trị viên cần
        đặt các biến này cho Lõi.
      </p>
      <template v-else-if="status.repo">
        <p>
          <a :href="status.repo.html_url" target="_blank" rel="noopener"><strong>{{ status.repo.full_name }}</strong></a>
          <span class="wk-small wk-muted"> · nhánh chính {{ status.repo.default_branch }}{{ status.repo.private ? ' · riêng tư' : '' }}</span>
        </p>
        <div class="wk-row"><button type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="busy" @click="unlink">Bỏ liên kết</button></div>
      </template>
      <template v-else>
        <p v-if="status.installations.length" class="wk-small">
          Đã cài cho: {{ status.installations.map((i) => i.account + (i.suspended ? ' (tạm ngưng)' : '')).join(', ') }}
        </p>
        <div v-if="repos?.length" class="wk-row">
          <select v-model="choice" aria-label="Chọn kho">
            <option value="">Chọn kho…</option>
            <option v-for="r in repos" :key="r.id" :value="r.fullName">{{ r.fullName }}{{ r.private ? ' (riêng tư)' : '' }}</option>
          </select>
          <button type="button" class="wk-btn wk-btn-small" :disabled="busy || !choice" @click="link">Liên kết</button>
        </div>
        <p v-else-if="repos && status.installations.length" class="wk-small wk-muted">GitHub App chưa được cấp quyền vào kho nào. Cài lại và chọn kho.</p>
        <div class="wk-row">
          <button type="button" class="wk-btn wk-btn-small" :class="{ 'wk-btn-secondary': status.installations.length }" :disabled="busy" @click="install">
            {{ status.installations.length ? 'Cài thêm / đổi quyền trên GitHub' : 'Cài GitHub App' }}
          </button>
        </div>
      </template>
    </template>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
  </section>
</template>
