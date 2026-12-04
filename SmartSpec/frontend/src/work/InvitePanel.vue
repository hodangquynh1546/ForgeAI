<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref } from 'vue'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { formatDateTime } from './labels'

/**
 * Mời vào workspace, team hoặc dự án (qua email hoặc liên kết) + danh sách lời mời đang chờ (chép từ WorkHub
 * components/Invitations.tsx). `path` = endpoint lời mời, `roles` = [{ value, label }], mặc định chọn vai trò cuối.
 */
const props = defineProps({
  path: { type: String, required: true },
  roles: { type: Array, required: true },
  title: { type: String, default: 'Mời' },
  hint: { type: String, default: '' },
})
const { data: pending, reload } = useResource(computed(() => props.path))
defineExpose({ reload })

const kind = ref('EMAIL')
const email = ref('')
const role = ref(props.roles[props.roles.length - 1].value)
const created = ref(null)
const copied = ref(false)
const error = ref(null)
const busy = ref(false)
const roleLabel = (value) => props.roles.find((r) => r.value === value)?.label ?? value
// WorkHub dựng liên kết theo FRONTEND_BASE_URL của nó; đổi về trang nhận lời mời của ứng dụng chung.
const inviteUrl = computed(() => {
  const url = created.value?.inviteUrl
  const token = url && /\/invitations\/([^/?#]+)/.exec(url)?.[1]
  return token ? `${window.location.origin}/invitations/${token}` : url
})

async function submit() {
  busy.value = true
  error.value = null
  created.value = null
  copied.value = false
  try {
    const body = kind.value === 'EMAIL' ? { kind: 'EMAIL', email: email.value.trim(), role: role.value } : { kind: 'LINK', role: role.value }
    created.value = await wh(props.path, { method: 'POST', body })
    email.value = ''
    reload()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function copy() {
  await navigator.clipboard.writeText(inviteUrl.value)
  copied.value = true
}
async function revoke(inv) {
  if (!await appConfirm('Thu hồi lời mời này?')) return
  try {
    await wh(`/api/invitations/${inv.id}`, { method: 'DELETE' })
    reload()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <section class="wk-card wk-stack">
    <h2>{{ title }}</h2>
    <p v-if="hint" class="wk-muted wk-small wk-prewrap">{{ hint }}</p>
    <form class="wk-stack" style="max-width: 560px" @submit.prevent="submit">
      <div class="wk-row" role="radiogroup" aria-label="Cách mời">
        <label class="wk-check" style="color: var(--text)"><input v-model="kind" type="radio" value="EMAIL" /> Qua email</label>
        <label class="wk-check" style="color: var(--text)"><input v-model="kind" type="radio" value="LINK" /> Liên kết mời</label>
      </div>
      <label v-if="kind === 'EMAIL'" class="wk-field"><span>Email người được mời</span><input v-model="email" type="text" inputmode="email" required /></label>
      <p v-else class="wk-muted wk-small wk-prewrap">Ai có liên kết đều tham gia được, cho tới khi liên kết hết hạn (7 ngày) hoặc bị thu hồi.</p>
      <label class="wk-field">
        <span>Vai trò</span>
        <select v-model="role"><option v-for="r in roles" :key="r.value" :value="r.value">{{ r.label }}</option></select>
      </label>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <div v-if="created" class="wk-card wk-info wk-stack">
        <span>{{ created.invitation.kind === 'EMAIL' ? `Đã gửi lời mời tới ${created.invitation.email}.` : 'Đã tạo liên kết mời. Hãy sao chép ngay: liên kết chỉ hiển thị một lần.' }}</span>
        <code class="wk-code">{{ inviteUrl }}</code>
        <div><button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="copy">{{ copied ? 'Đã sao chép' : 'Sao chép liên kết' }}</button></div>
      </div>
      <div><button type="submit" class="wk-btn" :disabled="busy">{{ kind === 'EMAIL' ? 'Gửi lời mời' : 'Tạo liên kết' }}</button></div>
    </form>
    <h3>Lời mời đang chờ</h3>
    <p v-if="!pending?.length" class="wk-muted">Không có lời mời nào đang chờ.</p>
    <div v-for="inv in pending ?? []" :key="inv.id" class="wk-between" style="border-bottom: 1px solid var(--border); padding: 6px 0">
      <div class="wk-stack" style="gap: 2px">
        <strong>{{ inv.kind === 'EMAIL' ? inv.email : 'Liên kết mời' }}</strong>
        <span class="wk-muted wk-small">
          {{ roleLabel(inv.role) }}<template v-if="inv.teamName"> · team {{ inv.teamName }}</template><template v-if="inv.projectName"> · dự án {{ inv.projectName }}</template> · mời bởi {{ inv.invitedByName }} · hết hạn {{ formatDateTime(inv.expiresAt) }}
        </span>
      </div>
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="revoke(inv)">Thu hồi</button>
    </div>
  </section>
</template>
