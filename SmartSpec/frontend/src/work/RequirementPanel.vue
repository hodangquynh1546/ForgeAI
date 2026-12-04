<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref, watch } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { wh } from './client'
import { errorMessage } from './errors'
import { useWork } from './context'
import { formatDateTime } from './labels'

/**
 * Task ↔ use case ở trang công việc: use case task đang làm theo (và phiên bản đặc tả), gắn/bỏ gắn, và cờ
 * "Yêu cầu đã thay đổi" kèm phần khác biệt do Lõi gửi sang. Người có quyền sửa task quyết định:
 * Giữ (nhận phiên bản mới, giữ trạng thái) hoặc Làm lại (nhận phiên bản mới và đưa task về Cần làm).
 */
const props = defineProps({
  issue: { type: Object, required: true },
  canEdit: { type: Boolean, default: false },
})
const emit = defineEmits(['changed'])
const { ssId } = useWork()

const spec = computed(() => props.issue.spec ?? null)
const change = computed(() => spec.value?.change ?? null)

// Use case của phiên bản đặc tả mới nhất đã hoàn tất (chỉ tải khi cần: có liên kết, hoặc mở ô gắn).
const version = ref(null)
const usecases = ref(null)
const loadError = ref(null)
async function loadUsecases() {
  if (usecases.value) return
  try {
    const { data } = await axiosClient.get(`/api/work/projects/${ssId.value}/spec-version`)
    version.value = data?.data ?? null
    if (!version.value) {
      usecases.value = []
      return
    }
    const res = await axiosClient.get(`/api/usecaseManagement/versions/${version.value.id}/usecases`)
    const rows = Array.isArray(res.data?.data) ? res.data.data : []
    usecases.value = rows.map((u) => ({ id: String(u.lineage_id || u._id), name: u.name, code: u.usecase_id ?? u.code ?? null }))
  } catch (e) {
    loadError.value = e.response?.data?.message || 'Không tải được danh sách use case'
    usecases.value = []
  }
}
watch(() => spec.value?.usecaseId, (id) => { if (id) loadUsecases() }, { immediate: true })

const linked = computed(() => (spec.value?.usecaseId ? usecases.value?.find((u) => u.id === spec.value.usecaseId) ?? null : null))
const linkedName = computed(() => linked.value?.name ?? (usecases.value ? 'Use case không còn trong phiên bản mới nhất' : '…'))

const picking = ref(false)
const choice = ref('')
const busy = ref(false)
const error = ref(null)
async function act(fn) {
  busy.value = true
  error.value = null
  try {
    await fn()
    emit('changed')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function startPick() {
  picking.value = true
  choice.value = spec.value?.usecaseId ?? ''
  await loadUsecases()
}
const saveLink = () =>
  act(async () => {
    await wh(`/api/issues/${props.issue.id}/usecase`, {
      method: 'PUT',
      body: { usecaseId: choice.value || null, specVersion: choice.value ? version.value?.number ?? null : null },
    })
    picking.value = false
  })
const decide = async (decision) => {
  if (decision === 'REWORK' && !await appConfirm('Làm lại: task nhận yêu cầu mới và quay về "Cần làm". Tiếp tục?')) return
  return act(() => wh(`/api/issues/${props.issue.id}/requirement-change/ack`, { method: 'POST', body: { decision } }))
}

const diffLines = computed(() =>
  String(change.value?.diff ?? '')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => ({ kind: l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'same', text: l.replace(/^[+-]\s?/, '') })),
)
const editorLink = computed(() => `/project/${ssId.value}/editor`)
</script>

<template>
  <section v-if="change" class="wk-card wk-stack rq-alert" role="alert">
    <div class="wk-between">
      <h2><span class="material-symbols-outlined">change_circle</span> Yêu cầu đã thay đổi</h2>
      <span class="wk-small wk-muted">{{ formatDateTime(change.at) }}</span>
    </div>
    <p v-if="change.removed" class="wk-small">
      Use case của task đã bị bỏ khỏi đặc tả ở phiên bản <strong>{{ change.toVersion }}</strong>. Task đang làm theo phiên bản
      <strong>{{ change.fromVersion ?? '(chưa ghi)' }}</strong>. Xác nhận sẽ gỡ liên kết use case.
    </p>
    <p v-else class="wk-small">
      Use case <strong>{{ linkedName }}</strong> đã đổi từ phiên bản <strong>{{ change.fromVersion ?? '(chưa ghi)' }}</strong> sang
      <strong>{{ change.toVersion }}</strong>. Xem phần khác biệt rồi chọn cách xử lý.
    </p>
    <pre v-if="diffLines.length" class="rq-diff" aria-label="Phần khác biệt"><span
      v-for="(l, i) in diffLines" :key="i" :class="`rq-${l.kind}`">{{ l.kind === 'add' ? '+ ' : l.kind === 'del' ? '− ' : '  ' }}{{ l.text }}
</span></pre>
    <p v-else class="wk-small wk-muted">Không có phần khác biệt chi tiết.</p>
    <div v-if="canEdit" class="wk-row">
      <button type="button" class="wk-btn" :disabled="busy" @click="decide('KEEP')">Giữ, theo phiên bản mới</button>
      <button type="button" class="wk-btn wk-btn-secondary" :disabled="busy" @click="decide('REWORK')">Làm lại từ đầu</button>
      <router-link :to="editorLink" class="wk-small">Mở use case trong Đặc tả</router-link>
    </div>
    <p v-else class="wk-small wk-muted">Người được giao hoặc người có quyền sửa task sẽ quyết định giữ hay làm lại.</p>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
  </section>

  <section class="wk-card wk-stack">
    <div class="wk-between">
      <h2>Use case</h2>
      <button v-if="canEdit && !picking && !change" type="button" class="wk-link" @click="startPick">{{ spec?.usecaseId ? 'Đổi' : 'Gắn use case' }}</button>
    </div>
    <template v-if="picking">
      <p v-if="usecases === null" class="wk-small wk-muted">Đang tải…</p>
      <p v-else-if="!version" class="wk-small wk-muted">Dự án chưa có phiên bản đặc tả hoàn tất.</p>
      <template v-else>
        <select v-model="choice" aria-label="Use case">
          <option value="">Không gắn use case</option>
          <option v-for="u in usecases" :key="u.id" :value="u.id">{{ u.name }}</option>
        </select>
        <span class="wk-small wk-muted">Theo phiên bản đặc tả {{ version.number }}</span>
        <div class="wk-row">
          <button type="button" class="wk-btn" :disabled="busy" @click="saveLink">Lưu</button>
          <button type="button" class="wk-btn wk-btn-secondary" :disabled="busy" @click="picking = false">Huỷ</button>
        </div>
      </template>
      <p v-if="loadError" class="wk-error-line">{{ loadError }}</p>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
    </template>
    <template v-else-if="spec?.usecaseId">
      <span>{{ linkedName }}</span>
      <span class="wk-small wk-muted">
        Làm theo phiên bản {{ spec.specVersion ?? '—' }}<template v-if="change"> · có phiên bản mới {{ change.toVersion }}</template>
      </span>
      <router-link :to="editorLink" class="wk-small">Xem trong Đặc tả</router-link>
    </template>
    <p v-else class="wk-small wk-muted">Chưa gắn use case. Gắn để task nhận cảnh báo khi yêu cầu thay đổi.</p>
  </section>
</template>

<style scoped>
.rq-alert { border-color: var(--ink); }
.rq-alert h2 { display: flex; align-items: center; gap: 6px; }
.rq-diff {
  margin: 0; max-height: 320px; overflow: auto; padding: 8px 10px; font-size: 12px; line-height: 1.6;
  background: var(--sunken); border-radius: var(--radius-sm, 6px); white-space: pre-wrap; word-break: break-word;
}
.rq-diff span { display: block; }
.rq-add { color: var(--success); }
.rq-del { color: var(--danger); text-decoration: line-through; }
.rq-same { color: var(--muted); }
</style>
