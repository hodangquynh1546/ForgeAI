<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import { formatDateTime } from '../labels'
import { ACTIVE_DEPLOY, apiError, DEPLOY_STATUS, SOURCE } from './labels'

/**
 * Tab "Deploy" (Cổng 5): deploy thử theo yêu cầu qua GitHub Actions (`forgeai-deploy.yml` của kho đã liên kết), lịch
 * sử deploy (cả CI khác tự báo bằng khoá dự án) và cấu hình (workflow, môi trường, địa chỉ ứng dụng). Lượt đang chạy
 * tự tải lại 5 giây (trạng thái đến từ webhook GitHub).
 */
const { ssId } = useWork()
const toast = useToast()
const base = computed(() => `/api/deploy/projects/${ssId.value}`)
const deployments = ref(null)
const releases = ref([])
const settings = ref(null)
const error = ref(null)

async function load() {
  try {
    const [d, r, s] = await Promise.all([
      axiosClient.get(`${base.value}/deployments`),
      axiosClient.get(`${base.value}/releases`),
      settings.value ? Promise.resolve(null) : axiosClient.get(`${base.value}/settings`),
    ])
    deployments.value = d.data.data
    releases.value = r.data.data.filter((x) => x.status === 'RELEASED')
    if (s) { settings.value = s.data.data; form.value.environment = settings.value.environments[0] }
    error.value = null
  } catch (e) {
    error.value = apiError(e, 'Không tải được lịch sử deploy')
    deployments.value ??= []
  }
}
onMounted(load)
const releaseOf = (id) => releases.value.find((r) => r._id === id)

const anyActive = computed(() => (deployments.value ?? []).some((d) => ACTIVE_DEPLOY.includes(d.status)))
let timer = null
watch(anyActive, (on) => { clearInterval(timer); if (on) timer = setInterval(load, 5000) })
onBeforeUnmount(() => clearInterval(timer))

const form = ref({ environment: '', releaseId: '', ref: '' })
const sending = ref(false)
async function deploy() {
  sending.value = true
  try {
    await axiosClient.post(`${base.value}/deployments`, { environment: form.value.environment, releaseId: form.value.releaseId || undefined, ref: form.value.ref || undefined })
    toast.success('Đã gửi yêu cầu deploy tới GitHub Actions')
    await load()
  } catch (e) {
    toast.error(apiError(e))
    await load()
  } finally {
    sending.value = false
  }
}

// cấu hình (chỉ chủ dự án lưu được)
const showSettings = ref(false)
const draft = ref(null)
function editSettings() {
  draft.value = { workflow: settings.value.workflow, environments: settings.value.environments.join(', '), app_url: settings.value.app_url ?? '' }
  showSettings.value = true
}
async function saveSettings() {
  try {
    const { data } = await axiosClient.put(`${base.value}/settings`, {
      workflow: draft.value.workflow, app_url: draft.value.app_url, environments: draft.value.environments.split(',').map((x) => x.trim()).filter(Boolean),
    })
    settings.value = { ...settings.value, ...data.data, ingest_key: settings.value.ingest_key }
    showSettings.value = false
    toast.success('Đã lưu cấu hình deploy')
  } catch (e) {
    toast.error(apiError(e))
  }
}
const showTemplate = ref(false)
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast.info('Đã chép') } catch { /* trình duyệt chặn */ }
}
const duration = (d) => {
  if (!d.finished_at) return ''
  const s = Math.round((new Date(d.finished_at) - new Date(d.started_at ?? d.created_at)) / 1000)
  return s < 60 ? `${s} giây` : `${Math.round(s / 60)} phút`
}
</script>

<template>
  <div class="wk-stack">
    <p v-if="error" class="wk-card wk-alert">{{ error }}</p>

    <section v-if="settings" class="wk-card wk-stack">
      <div class="wk-between">
        <h2>Deploy thử</h2>
        <span class="wk-row">
          <a v-if="settings.app_url" :href="settings.app_url" target="_blank" rel="noopener" class="wk-small">Mở ứng dụng</a>
          <button class="wk-link" type="button" @click="editSettings">Cấu hình</button>
        </span>
      </div>
      <form class="wk-row dp-form" @submit.prevent="deploy">
        <select v-model="form.environment" aria-label="Môi trường">
          <option v-for="env in settings.environments" :key="env" :value="env">{{ env }}</option>
        </select>
        <select v-model="form.releaseId" aria-label="Bản phát hành">
          <option value="">Nhánh/tag tuỳ chọn…</option>
          <option v-for="r in releases" :key="r._id" :value="r._id">Bản {{ r.version }}{{ r.tag ? ` (${r.tag.name})` : '' }}</option>
        </select>
        <input v-if="!form.releaseId" v-model="form.ref" placeholder="Nhánh hoặc tag (mặc định: nhánh chính)" aria-label="Nhánh hoặc tag" />
        <button class="wk-btn" type="submit" :disabled="sending">Deploy</button>
      </form>
      <p class="wk-small wk-muted">
        ForgeAI chạy workflow <code>{{ settings.workflow }}</code> trong kho đã liên kết (GitHub App cần quyền <em>Actions: Read and write</em>).
        <button class="wk-link" type="button" @click="showTemplate = !showTemplate">{{ showTemplate ? 'Ẩn workflow mẫu' : 'Xem workflow mẫu' }}</button>
      </p>
      <div v-if="showTemplate" class="wk-stack">
        <pre class="dp-code">{{ settings.workflowTemplate }}</pre>
        <div class="wk-row"><button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="copy(settings.workflowTemplate)">Chép workflow</button>
          <span class="wk-small wk-muted">Lưu vào <code>.github/workflows/{{ settings.workflow }}</code>, thêm secret <code>FORGEAI_KEY</code> (khoá dự án ở tab Lỗi bản deploy).</span></div>
      </div>
      <form v-if="showSettings" class="wk-stack dp-settings" @submit.prevent="saveSettings">
        <label class="wk-field">File workflow <input v-model="draft.workflow" /></label>
        <label class="wk-field">Môi trường (cách nhau bởi dấu phẩy) <input v-model="draft.environments" /></label>
        <label class="wk-field">Địa chỉ ứng dụng <input v-model="draft.app_url" placeholder="https://…" /></label>
        <div class="wk-row">
          <button class="wk-btn wk-btn-small" type="submit">Lưu</button>
          <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="showSettings = false">Huỷ</button>
          <span class="wk-small wk-muted">Chỉ chủ dự án lưu được.</span>
        </div>
      </form>
    </section>

    <section class="wk-card wk-stack">
      <h2>Lịch sử deploy</h2>
      <p v-if="deployments === null" class="wk-muted">Đang tải…</p>
      <p v-else-if="!deployments.length" class="wk-muted wk-small">Chưa có lần deploy nào.</p>
      <table v-else class="wk-table">
        <thead><tr><th>Lúc</th><th>Môi trường</th><th>Bản / nhánh</th><th>Trạng thái</th><th>Nguồn</th><th></th></tr></thead>
        <tbody>
          <tr v-for="d in deployments" :key="d._id">
            <td class="wk-small">{{ formatDateTime(d.created_at) }}</td>
            <td>{{ d.environment }}</td>
            <td class="wk-small">{{ releaseOf(d.release_id) ? `Bản ${releaseOf(d.release_id).version}` : '' }} <code v-if="d.ref">{{ d.ref }}</code><span v-if="d.sha" class="wk-muted"> {{ d.sha.slice(0, 7) }}</span></td>
            <td>
              <span class="wk-chip" :class="{ 'wk-blocked': d.status === 'FAILURE', 'dp-ok': d.status === 'SUCCESS' }">{{ DEPLOY_STATUS[d.status] }}</span>
              <span v-if="duration(d)" class="wk-small wk-muted"> {{ duration(d) }}</span>
              <div v-if="d.error" class="wk-error-line">{{ d.error }}</div>
            </td>
            <td class="wk-small">{{ SOURCE[d.source] }}</td>
            <td class="wk-small wk-row">
              <a v-if="d.url" :href="d.url" target="_blank" rel="noopener">Mở bản deploy</a>
              <a v-if="d.run_url" :href="d.run_url" target="_blank" rel="noopener">Nhật ký CI</a>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.dp-form select, .dp-form input { min-width: 160px; }
.dp-code { margin: 0; padding: 10px; background: var(--sunken); border-radius: var(--radius-sm); font-size: 12px; white-space: pre; overflow: auto; max-height: 360px; }
.dp-settings { border-top: 1px solid var(--border); padding-top: 10px; }
.dp-ok { background: var(--ink); color: var(--ink-text); }
</style>
