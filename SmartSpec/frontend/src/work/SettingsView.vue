<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import GithubRepoCard from './runs/GithubRepoCard.vue'
import { METHODOLOGY_LABELS, PROJECT_STATUS_LABELS, resizeToSquare, STATUS_LABELS } from './labels'

const router = useRouter()
const { ssId, whId, project, workflowEntries, reloadProject, reloadWorkflow, bump } = useWork()
// Mở bằng URL mà không có quyền: quay về Tổng quan (backend cũng sẽ từ chối).
watch(project, (p) => p && !p.permissions.includes('UPDATE_PROJECT') && router.replace(`/project/${ssId.value}/work`), { immediate: true })
const archived = computed(() => project.value?.status === 'ARCHIVED')
const projectPath = computed(() => `/api/projects/${whId.value}`)

// Thông tin dự án
const details = reactive({ name: '', description: '', startDate: '', endDate: '', methodology: 'SCRUM' })
watch(
  () => project.value?.id,
  () => {
    const p = project.value
    if (!p) return
    Object.assign(details, { name: p.name, description: p.description ?? '', startDate: p.startDate ?? '', endDate: p.endDate ?? '', methodology: p.methodology })
  },
  { immediate: true },
)
const detailsMsg = ref(null)
async function saveDetails() {
  detailsMsg.value = null
  try {
    await wh(projectPath.value, {
      method: 'PUT',
      body: { name: details.name, description: details.description, startDate: details.startDate || null, endDate: details.endDate || null, methodology: details.methodology },
    })
    reloadProject()
    bump()
    detailsMsg.value = { ok: true, text: 'Đã lưu thay đổi.' }
  } catch (e) {
    detailsMsg.value = { ok: false, text: errorMessage(e) }
  }
}

// Ảnh dự án
const fileInput = ref(null)
const pictureBusy = ref(false)
const pictureMsg = ref(null)
const pictureSrc = computed(() => (project.value?.avatarUrl ? `/wh${project.value.avatarUrl}` : null))
async function pictureRun(action, done) {
  pictureBusy.value = true
  pictureMsg.value = null
  try {
    await action()
    reloadProject()
    pictureMsg.value = { ok: true, text: done }
  } catch (e) {
    pictureMsg.value = { ok: false, text: errorMessage(e) }
  } finally {
    pictureBusy.value = false
  }
}
async function choosePicture(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) return void (pictureMsg.value = { ok: false, text: 'Hãy chọn một tệp ảnh.' })
  await pictureRun(async () => {
    const form = new FormData()
    form.append('file', await resizeToSquare(file), 'project.jpg')
    await wh(`${projectPath.value}/avatar`, { method: 'PUT', body: form })
  }, 'Đã cập nhật ảnh dự án.')
}
const removePicture = () => pictureRun(() => wh(`${projectPath.value}/avatar`, { method: 'DELETE' }), 'Đã xóa ảnh dự án.')

// Trạng thái
const statusMsg = ref(null)
async function changeStatus(status) {
  if (status === project.value.status) return
  if (status === 'ARCHIVED' && !await appConfirm('Lưu trữ dự án? Dự án sẽ chuyển sang chế độ chỉ xem cho đến khi đổi trạng thái.')) return void reloadProject()
  statusMsg.value = null
  try {
    await wh(`${projectPath.value}/status`, { method: 'PUT', body: { status } })
    reloadProject()
    statusMsg.value = { ok: true, text: `Đã chuyển sang "${PROJECT_STATUS_LABELS[status]}".` }
  } catch (e) {
    statusMsg.value = { ok: false, text: errorMessage(e) }
    reloadProject()
  }
}

// Cột của Board
const REQUIRED = new Set(['TO_DO', 'IN_PROGRESS', 'DONE'])
const rows = ref([])
watch(workflowEntries, (e) => (rows.value = (e ?? []).map((r) => ({ ...r }))), { immediate: true })
const workflowMsg = ref(null)
async function saveWorkflow() {
  workflowMsg.value = null
  try {
    await wh(`${projectPath.value}/workflow`, { method: 'PUT', body: rows.value })
    reloadWorkflow()
    workflowMsg.value = { ok: true, text: 'Đã lưu cấu hình cột.' }
  } catch (e) {
    workflowMsg.value = { ok: false, text: errorMessage(e) }
  }
}

// Ngưỡng cảnh báo
const { data: alertSettings, error: alertError } = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/alert-settings` : null)))
const alerts = ref(null)
watch(alertSettings, (v) => (alerts.value = v ? { ...v } : null), { immediate: true })
const num = (value) => Math.max(0, Number.parseInt(value, 10) || 0)
const alertMsg = ref(null)
const alertBusy = ref(false)
async function saveAlerts() {
  alertBusy.value = true
  alertMsg.value = null
  try {
    await wh(`${projectPath.value}/alert-settings`, { method: 'PUT', body: alerts.value })
    alertMsg.value = { ok: true, text: 'Đã lưu ngưỡng cảnh báo.' }
  } catch (e) {
    alertMsg.value = { ok: false, text: errorMessage(e) }
  } finally {
    alertBusy.value = false
  }
}
const ALERT_NUMBERS = [
  ['dueSoonDays', 'Sắp đến hạn trong (ngày)', 30],
  ['noProgressDays', 'Không cập nhật quá (ngày)', 90],
  ['sprintRiskDaysLeft', 'Sprint nguy cơ: còn ≤ (ngày)', 30],
  ['sprintRiskOpenPct', '…mà chưa xong ≥ (%)', 100],
  ['overloadOpenIssues', 'Quá tải: hơn (việc mỗi người)', 200],
  ['scopeChangePct', 'Phạm vi sprint tăng ≥ (%)', 500],
]
</script>

<template>
  <div v-if="project" class="wk-two">
    <section class="wk-card wk-stack">
      <h2>Thông tin dự án</h2>
      <form class="wk-stack" @submit.prevent="saveDetails">
        <label class="wk-field"><span>Mã dự án (không đổi được)</span><input :value="project.key" type="text" disabled /></label>
        <label class="wk-field"><span>Tên dự án</span><input v-model="details.name" type="text" required maxlength="100" :disabled="archived" /></label>
        <label class="wk-field"><span>Mô tả</span><textarea v-model="details.description" maxlength="2000" :disabled="archived" /></label>

        <div class="wk-stack" style="gap: 6px">
          <span class="wk-muted wk-small">Ảnh đại diện</span>
          <div class="wk-row">
            <span class="wk-avatar" style="width: 48px; height: 48px; border-radius: 12px; font-size: 18px">
              <img v-if="pictureSrc" :src="pictureSrc" :alt="project.name" />
              <template v-else>{{ project.name[0]?.toUpperCase() }}</template>
            </span>
            <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="pictureBusy || archived" @click="fileInput.click()">Đổi ảnh</button>
            <button v-if="project.avatarUrl" type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="pictureBusy || archived" @click="removePicture">Xóa ảnh</button>
            <input ref="fileInput" type="file" accept="image/jpeg,image/png,image/webp" hidden @change="choosePicture" />
          </div>
          <span v-if="pictureMsg" :class="pictureMsg.ok ? 'wk-success' : 'wk-error-line'">{{ pictureMsg.text }}</span>
        </div>

        <div class="wk-row">
          <label class="wk-field"><span>Bắt đầu</span><input v-model="details.startDate" type="date" :disabled="archived" /></label>
          <label class="wk-field"><span>Kết thúc dự kiến</span><input v-model="details.endDate" type="date" :min="details.startDate || undefined" :disabled="archived" /></label>
        </div>
        <label class="wk-field">
          <span>Phương pháp</span>
          <select v-model="details.methodology" :disabled="archived"><option v-for="(label, value) in METHODOLOGY_LABELS" :key="value" :value="value">{{ label }}</option></select>
        </label>
        <span v-if="detailsMsg" :class="detailsMsg.ok ? 'wk-success' : 'wk-error-line'">{{ detailsMsg.text }}</span>
        <div><button type="submit" class="wk-btn" :disabled="archived">Lưu</button></div>
      </form>
    </section>

    <div class="wk-col">
      <GithubRepoCard />
      <section class="wk-card wk-stack">
        <h2>Trạng thái</h2>
        <label class="wk-field">
          <span>Trạng thái dự án</span>
          <select :value="project.status" @change="changeStatus($event.target.value)">
            <option v-for="(label, value) in PROJECT_STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
          </select>
        </label>
        <span v-if="statusMsg" :class="statusMsg.ok ? 'wk-success' : 'wk-error-line'">{{ statusMsg.text }}</span>
      </section>

      <section class="wk-card wk-stack">
        <h2>Cột của Board</h2>
        <p class="wk-muted wk-small wk-prewrap">Đổi tên các cột và ẩn Code review / Kiểm thử nếu team không dùng. Chỉ ẩn được khi không còn công việc ở trạng thái đó.</p>
        <form class="wk-stack" @submit.prevent="saveWorkflow">
          <div v-for="row in rows" :key="row.status" class="wk-row">
            <label class="wk-field"><span>Cột “{{ STATUS_LABELS[row.status] }}”</span><input v-model="row.name" type="text" required maxlength="40" /></label>
            <label class="wk-check" style="align-self: flex-end; padding-bottom: 8px"><input v-model="row.enabled" type="checkbox" :disabled="REQUIRED.has(row.status)" /> Dùng</label>
          </div>
          <span v-if="workflowMsg" :class="workflowMsg.ok ? 'wk-success' : 'wk-error-line'">{{ workflowMsg.text }}</span>
          <div><button type="submit" class="wk-btn">Lưu cấu hình cột</button></div>
        </form>
      </section>

      <section class="wk-card wk-stack">
        <h2>Ngưỡng cảnh báo</h2>
        <p v-if="alertError" class="wk-error-line">{{ alertError }}</p>
        <p v-else-if="!alerts" class="wk-muted">Đang tải…</p>
        <form v-else class="wk-stack" @submit.prevent="saveAlerts">
          <p class="wk-muted wk-small wk-prewrap">Đặt 0 để tắt một quy tắc. Ngưỡng vừa phải giúp tránh gửi quá nhiều thông báo.</p>
          <label class="wk-check" style="color: var(--text)"><input v-model="alerts.overdueEnabled" type="checkbox" /> Báo công việc quá hạn</label>
          <label class="wk-check" style="color: var(--text)"><input v-model="alerts.blockedEnabled" type="checkbox" /> Báo khi công việc bị đánh dấu Blocked</label>
          <div class="wk-row">
            <label v-for="[key, label, max] in ALERT_NUMBERS" :key="key" class="wk-field" style="flex: 1 1 45%">
              <span>{{ label }}</span>
              <input :value="alerts[key]" type="number" min="0" :max="max" @input="alerts[key] = num($event.target.value)" />
            </label>
          </div>
          <span v-if="alertMsg" :class="alertMsg.ok ? 'wk-success' : 'wk-error-line'">{{ alertMsg.text }}</span>
          <div><button type="submit" class="wk-btn" :disabled="alertBusy">Lưu ngưỡng</button></div>
        </form>
      </section>
    </div>
  </div>
</template>
