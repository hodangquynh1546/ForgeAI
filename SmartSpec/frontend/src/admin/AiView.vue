<script setup>
import { appConfirm, appPrompt } from '@/utils/dialog'
import { onMounted, ref } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import AdminAiUsagePanel from '@/components/admin/AdminAiUsagePanel.vue'
import AdminAiGroupsPanel from '@/components/admin/AdminAiGroupsPanel.vue'
import { apiError, fmtDate, fmtNumber, fromNow } from './shared'

/**
 * AI trên máy chủ (sinh use case, sơ đồ, CSDL, test case, AI lập kế hoạch) gọi Claude bằng các API key ở đây, xoay vòng giữa
 * key đang bật. "Kiểm tra" gọi thử 1 token để biết key còn hợp lệ, còn credit hay bị giới hạn. Mức dùng và hạn mức theo nhóm bên dưới.
 */
const toast = useToast()
const keys = ref(null)
const failure = ref(null)
const busy = ref({})
const checks = ref({})
const aiUsage = ref(null)

async function load() {
  try {
    const { data } = await axiosClient.get('/api/keys')
    keys.value = data.data
    failure.value = null
  } catch (e) {
    failure.value = apiError(e, 'Không tải được API key')
    keys.value ??= []
  }
}
onMounted(load)

async function act(k, fn, ok) {
  busy.value[k.id] = true
  try {
    await fn()
    if (ok) toast.success(ok)
    await load()
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value[k.id] = false
  }
}
async function test(k) {
  busy.value[k.id] = true
  checks.value = { ...checks.value, [k.id]: { pending: true } }
  try {
    const { data } = await axiosClient.post(`/api/keys/${k.id}/test`)
    checks.value = { ...checks.value, [k.id]: data.data }
  } catch (e) {
    checks.value = { ...checks.value, [k.id]: { ok: false, message: apiError(e) } }
  } finally {
    busy.value[k.id] = false
  }
}
const toggle = async (k) => (k.is_active ? await appConfirm(`Tắt key "${k.display_name || 'Key Claude'}"? AI trên máy chủ sẽ không dùng key này cho tới khi bật lại.`, { confirmLabel: 'Tắt key', danger: true }) : true) && act(k, () => axiosClient.patch(`/api/keys/${k.id}`, { is_active: !k.is_active }), k.is_active ? 'Đã tắt key' : 'Đã bật key')
const rename = async (k) => {
  const name = await appPrompt('', { title: 'Đổi tên key', label: 'Tên hiển thị', value: k.display_name || '', placeholder: 'Ví dụ: Key chính', required: true })
  if (name === null) return
  act(k, () => axiosClient.patch(`/api/keys/${k.id}`, { display_name: name.trim() }), 'Đã đổi tên')
}
const remove = async (k) =>
  await appConfirm(`Xoá key "${k.display_name || k.key_value}"? AI trên máy chủ sẽ không dùng key này nữa.`) &&
  act(k, () => axiosClient.delete(`/api/keys/${k.id}`), 'Đã xoá key')

const adding = ref(false)
const form = ref({ key_value: '', display_name: '' })
const saving = ref(false)
async function create() {
  saving.value = true
  try {
    const { data } = await axiosClient.post('/api/keys', { key_value: form.value.key_value.trim(), provider: 'claude', model_name: '', is_active: true })
    const id = data.data?.id
    if (id && form.value.display_name.trim()) await axiosClient.patch(`/api/keys/${id}`, { display_name: form.value.display_name.trim() })
    toast.success('Đã thêm key')
    form.value = { key_value: '', display_name: '' }
    adding.value = false
    await load()
    const k = keys.value.find((x) => x.id === id)
    if (k) test(k)
  } catch (e) {
    toast.error(apiError(e, 'Không thêm được key'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>AI và API key</h1>
      <p>Key Claude cho AI trên máy chủ, mức dùng và hạn mức theo nhóm.</p>
    </div>
  </header>

  <section class="ad-panel">
    <div class="wk-between">
      <h2>API key Claude</h2>
      <button class="wk-btn wk-btn-small" type="button" @click="adding = !adding">Thêm key</button>
    </div>
    <p class="wk-small wk-muted" style="margin: 0">
      Dùng cho tính năng AI chạy trên máy chủ: sinh use case từ yêu cầu, sơ đồ, CSDL, test case, AI lập kế hoạch. Cần key tạo ở
      console.anthropic.com và còn credit. Gói Claude Pro/Max không dùng được ở đây; chúng chỉ chạy AI làm task trên máy lập trình viên (extension VS Code).
    </p>
    <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

    <form v-if="adding" class="ad-form" @submit.prevent="create">
      <label>API key<input v-model="form.key_value" type="password" required placeholder="sk-ant-…" autocomplete="off" /></label>
      <label>Tên hiển thị<input v-model="form.display_name" type="text" placeholder="Ví dụ: Key chính" /></label>
      <div class="wk-row">
        <button class="wk-btn" type="submit" :disabled="saving || !form.key_value.trim()">{{ saving ? 'Đang lưu…' : 'Lưu và kiểm tra' }}</button>
        <button class="wk-btn wk-btn-secondary" type="button" @click="adding = false">Huỷ</button>
      </div>
    </form>

    <div class="ad-table-wrap">
      <table class="ad-table">
        <thead>
          <tr><th>Key</th><th>Trạng thái</th><th class="num">Lượt dùng</th><th>Dùng gần nhất</th><th>Thêm ngày</th><th>Kiểm tra</th><th class="actions"></th></tr>
        </thead>
        <tbody>
          <tr v-if="keys === null"><td colspan="7" class="ad-empty">Đang tải…</td></tr>
          <tr v-else-if="!keys.length"><td colspan="7" class="ad-empty">Chưa có key nào. AI trên máy chủ sẽ báo lỗi cho tới khi thêm key.</td></tr>
          <tr v-for="k in keys" :key="k.id">
            <td><div class="ad-person"><div><strong>{{ k.display_name || 'Key Claude' }}</strong><small><code>{{ k.key_value }}</code></small></div></div></td>
            <td><span class="ad-pill ad-dot" :class="k.is_active ? 'ok' : 'bad'">{{ k.is_active ? 'Đang bật' : 'Đã tắt' }}</span></td>
            <td class="num">{{ fmtNumber(k.usage_count) }}</td>
            <td>{{ k.last_used ? fromNow(k.last_used) : 'Chưa dùng' }}</td>
            <td>{{ fmtDate(k.createAt) }}</td>
            <td style="max-width: 320px">
              <span v-if="checks[k.id]?.pending" class="wk-muted wk-small">Đang gọi thử…</span>
              <span v-else-if="checks[k.id]" class="ad-pill" :class="checks[k.id].ok ? 'ok' : 'bad'" style="white-space: normal">{{ checks[k.id].message }}</span>
              <span v-else class="wk-muted wk-small">—</span>
            </td>
            <td class="actions">
              <button class="ad-icon-btn" type="button" title="Kiểm tra key" :disabled="busy[k.id]" @click="test(k)"><span class="material-symbols-outlined">network_check</span></button>
              <button class="ad-icon-btn ad-toggle" :class="k.is_active ? 'on' : 'off'" type="button" :title="k.is_active ? 'Đang bật: bấm để tắt' : 'Đang tắt: bấm để bật'" :aria-pressed="k.is_active" :disabled="busy[k.id]" @click="toggle(k)"><span class="material-symbols-outlined">{{ k.is_active ? 'toggle_on' : 'toggle_off' }}</span></button>
              <button class="ad-icon-btn" type="button" title="Đổi tên" :disabled="busy[k.id]" @click="rename(k)"><span class="material-symbols-outlined">edit</span></button>
              <button class="ad-icon-btn danger" type="button" title="Xoá key" :disabled="busy[k.id]" @click="remove(k)"><span class="material-symbols-outlined">delete</span></button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <AdminAiUsagePanel ref="aiUsage" />
  <AdminAiGroupsPanel @changed="aiUsage?.reload()" />
</template>
