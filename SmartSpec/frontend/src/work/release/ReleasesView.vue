<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, onMounted, ref } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { useWork } from '../context'
import { formatDateTime } from '../labels'
import WkMarkdown from '../WkMarkdown.vue'
import { apiError, RELEASE_STATUS } from './labels'

/**
 * Tab "Phát hành" (Cổng 5): mỗi sprint một bản phát hành. Tạo từ sprint → ghi chú tự sinh (việc đã xong theo loại + use
 * case đáp ứng), sửa được khi còn nháp → Phát hành (chốt; kho GitHub đã liên kết thì tạo tag v<phiên bản>) → Deploy.
 */
const { ssId } = useWork()
const toast = useToast()
const base = computed(() => `/api/deploy/projects/${ssId.value}`)
const releases = ref(null)
const sprints = ref([])
const error = ref(null)
const busy = ref(false)
const environments = ref(['preview'])

async function load() {
  try {
    let sprintErr = null
    const [r, s, st] = await Promise.all([
      axiosClient.get(`${base.value}/releases`),
      axiosClient.get(`${base.value}/sprints`).catch((e) => {
        sprintErr = e
        return { data: { data: [] } }
      }),
      // cài đặt deploy chỉ người quản lý đọc được: không có thì dùng môi trường mặc định
      axiosClient.get(`${base.value}/settings`).catch(() => null),
    ])
    releases.value = r.data.data
    sprints.value = s.data.data ?? []
    if (st) environments.value = st.data.data.environments
    error.value = sprintErr ? apiError(sprintErr, 'Không tải được danh sách sprint (không chọn được sprint cho bản phát hành)') : null
  } catch (e) {
    error.value = apiError(e, 'Không tải được bản phát hành')
    releases.value ??= []
  }
}
onMounted(load)

// tạo mới
const form = ref({ sprintId: '', version: '', name: '' })
const usedSprints = computed(() => new Set((releases.value ?? []).map((r) => r.sprint?.id)))
const sprintChoices = computed(() => sprints.value.filter((s) => !usedSprints.value.has(s.id)))
const SPRINT_STATE = { ACTIVE: 'đang chạy', COMPLETED: 'đã xong', FUTURE: 'chưa bắt đầu' }
async function create() {
  if (!form.value.sprintId) return
  busy.value = true
  try {
    const { data } = await axiosClient.post(`${base.value}/releases`, { sprintId: form.value.sprintId, version: form.value.version || undefined, name: form.value.name || undefined })
    toast.success(`Đã tạo bản ${data.data.version}`)
    form.value = { sprintId: '', version: '', name: '' }
    await load()
    open.value = data.data._id
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value = false
  }
}

// chi tiết + sửa
const open = ref(null)
const editing = ref(null) // { id, notes, name, version }
function startEdit(r) { editing.value = { id: r._id, notes: r.notes, name: r.name, version: r.version } }
async function act(r, path, method = 'post', body, ok) {
  busy.value = true
  try {
    const { data } = await axiosClient[method](`${base.value}/releases/${r._id}${path}`, body)
    if (ok) ok(data?.data)
    await load()
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value = false
  }
}
const save = (r) => act(r, '', 'put', { notes: editing.value.notes, name: editing.value.name, version: editing.value.version }, () => { editing.value = null; toast.success('Đã lưu') })
const refresh = async (r) => await appConfirm('Lấy lại việc đã xong của sprint và sinh lại ghi chú? Phần ghi chú bạn đã sửa sẽ bị thay.') && act(r, '/refresh', 'post', undefined, () => toast.success('Đã cập nhật'))
const publish = async (r) => await appConfirm(`Phát hành bản ${r.version}? Sau đó không sửa nội dung được nữa.`) && act(r, '/publish', 'post', undefined, (d) => {
  toast.success(`Đã phát hành ${r.version}${d?.release?.tag ? ` · tag ${d.release.tag.name}` : ''}`)
  if (d?.warning) toast.warning(d.warning)
})
const remove = async (r) => await appConfirm(`Xoá bản nháp ${r.version}?`) && act(r, '', 'delete', undefined, () => toast.info('Đã xoá'))

// deploy nhanh một bản
const deploying = ref(null)
async function deploy(r, environment) {
  deploying.value = r._id + environment
  try {
    await axiosClient.post(`${base.value}/deployments`, { releaseId: r._id, environment })
    toast.success(`Đã yêu cầu deploy ${r.version} lên ${environment}. Theo dõi ở tab Deploy.`)
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    deploying.value = null
  }
}
</script>

<template>
  <div class="wk-stack">
    <p v-if="error" class="wk-card wk-alert">{{ error }}</p>

    <section class="wk-card wk-stack">
      <h2>Tạo bản phát hành từ sprint</h2>
      <p class="wk-muted wk-small">Bản phát hành gom các việc đã xong của sprint. Ghi chú phát hành được sinh tự động theo loại việc và use case, sửa được trước khi phát hành.</p>
      <form class="wk-row rl-form" @submit.prevent="create">
        <select v-model="form.sprintId" aria-label="Sprint" required>
          <option value="" disabled>Chọn sprint…</option>
          <option v-for="s in sprintChoices" :key="s.id" :value="s.id">{{ s.name }} ({{ SPRINT_STATE[s.status] ?? s.status }}, {{ s.doneIssueCount }}/{{ s.issueCount }} xong)</option>
        </select>
        <input v-model="form.version" placeholder="Phiên bản (tự đánh số)" aria-label="Phiên bản" />
        <input v-model="form.name" placeholder="Tên (mặc định = tên sprint)" aria-label="Tên bản phát hành" />
        <button class="wk-btn" type="submit" :disabled="busy || !form.sprintId">Tạo bản phát hành</button>
      </form>
      <p v-if="!sprints.length" class="wk-small wk-muted">Dự án chưa có sprint nào.</p>
    </section>

    <section class="wk-card wk-stack">
      <h2>Bản phát hành</h2>
      <p v-if="releases === null" class="wk-muted">Đang tải…</p>
      <p v-else-if="!releases.length" class="wk-muted wk-small">Chưa có bản phát hành nào.</p>
      <article v-for="r in releases ?? []" :key="r._id" class="rl-item">
        <header class="wk-between">
          <button type="button" class="rl-title" :aria-expanded="open === r._id" @click="open = open === r._id ? null : r._id">
            <strong>{{ r.version }}</strong> <span>{{ r.name }}</span>
            <span class="wk-chip" :class="{ 'rl-released': r.status === 'RELEASED' }">{{ RELEASE_STATUS[r.status] }}</span>
            <span class="wk-small wk-muted">{{ r.items.length }} việc · {{ r.released_at ? `phát hành ${formatDateTime(r.released_at)}` : `tạo ${formatDateTime(r.created_at)}` }}</span>
          </button>
          <span class="wk-row">
            <a v-if="r.tag?.url" :href="r.tag.url" target="_blank" rel="noopener" class="wk-small">{{ r.tag.name }}</a>
            <template v-if="r.status === 'DRAFT'">
              <button class="wk-btn wk-btn-small" type="button" :disabled="busy" @click="publish(r)">Phát hành</button>
            </template>
            <template v-else>
              <button v-for="env in environments.slice(0, 2)" :key="env" class="wk-btn wk-btn-small wk-btn-secondary" type="button" :disabled="!!deploying" @click="deploy(r, env)">Deploy {{ env }}</button>
            </template>
          </span>
        </header>
        <div v-if="open === r._id" class="wk-stack rl-body">
          <template v-if="editing?.id === r._id">
            <div class="wk-row">
              <input v-model="editing.version" aria-label="Phiên bản" />
              <input v-model="editing.name" aria-label="Tên" />
            </div>
            <textarea v-model="editing.notes" rows="14" aria-label="Ghi chú phát hành" />
            <div class="wk-row">
              <button class="wk-btn wk-btn-small" type="button" :disabled="busy" @click="save(r)">Lưu</button>
              <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="editing = null">Huỷ</button>
            </div>
          </template>
          <template v-else>
            <WkMarkdown :source="r.notes" />
            <div v-if="r.status === 'DRAFT'" class="wk-row">
              <button class="wk-link" type="button" @click="startEdit(r)">Sửa ghi chú</button>
              <button class="wk-link" type="button" :disabled="busy" @click="refresh(r)">Lấy lại từ sprint</button>
              <button class="wk-link rl-danger" type="button" :disabled="busy" @click="remove(r)">Xoá bản nháp</button>
            </div>
          </template>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.rl-form select, .rl-form input { min-width: 160px; }
.rl-item { border-top: 1px solid var(--border); padding: 10px 0; }
.rl-item:first-of-type { border-top: none; }
.rl-title { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; background: none; border: none; padding: 0; cursor: pointer; color: var(--text); font: inherit; text-align: left; }
.rl-released { background: var(--ink); color: var(--ink-text); }
.rl-body { padding: 8px 0 0; }
.rl-body textarea { width: 100%; font-family: ui-monospace, monospace; font-size: 12px; }
.rl-danger { color: var(--danger); }
</style>
