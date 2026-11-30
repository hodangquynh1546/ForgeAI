<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh, whUser } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { forgetProjectMap, smartspecProjectOf } from '../projectMap'
import { INVITATION_STATUS_TEXT, invitationRoleLabel } from '../labels'
import '../work.css'

/**
 * Trang mở từ liên kết lời mời (`/invitations/:token`). Khi WorkHub đặt FRONTEND_BASE_URL = địa chỉ ứng dụng chung,
 * liên kết trong email/được sao chép sẽ mở thẳng trang này.
 */
const route = useRoute()
const router = useRouter()
const token = computed(() => String(route.params.token))
const { data: invitation, error } = useResource(computed(() => `/api/public/invitations/${token.value}`))
const me = ref(null)
whUser().then((u) => (me.value = u)).catch(() => {})

const actionError = ref(null)
const declined = ref(false)
const busy = ref(false)
const target = computed(() => {
  const i = invitation.value
  if (!i) return ''
  if (i.projectName) return `dự án ${i.projectName} (workspace ${i.workspaceName})`
  if (i.teamName) return `team ${i.teamName} (workspace ${i.workspaceName})`
  return `workspace ${i.workspaceName}`
})
const wrongAccount = computed(() => invitation.value?.kind === 'EMAIL' && me.value && me.value.email !== invitation.value.email)

async function accept() {
  busy.value = true
  actionError.value = null
  try {
    const r = await wh('/api/invitations/accept', { method: 'POST', body: { token: token.value } })
    forgetProjectMap()
    if (r.projectId) {
      const ss = await smartspecProjectOf(r.projectId)
      return router.push(ss ? `/project/${ss}/work` : '/dashboard')
    }
    router.push(r.teamId ? `/org/teams/${r.teamId}` : `/org/workspaces/${r.workspaceId}`)
  } catch (e) {
    actionError.value = errorMessage(e)
    busy.value = false
  }
}
async function decline() {
  busy.value = true
  actionError.value = null
  try {
    await wh('/api/invitations/decline', { method: 'POST', body: { token: token.value } })
    declined.value = true
  } catch (e) {
    actionError.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="wk wk-page" style="max-width: 560px">
    <section class="wk-card wk-stack" style="margin-top: 40px">
      <h2 style="font-size: 18px">Bạn được mời tham gia</h2>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <p v-else-if="!invitation" class="wk-muted">Đang tải…</p>
      <template v-else>
        <p class="wk-prewrap">
          <strong>{{ invitation.invitedByName }}</strong> mời bạn tham gia <strong>{{ target }}</strong> với vai trò
          <strong>{{ invitationRoleLabel(invitation.teamId, invitation.role, invitation.projectId) }}</strong>.
        </p>
        <p v-if="invitation.status !== 'PENDING'" class="wk-card wk-info">{{ INVITATION_STATUS_TEXT[invitation.status] }}</p>
        <p v-else-if="declined" class="wk-card wk-info">Bạn đã từ chối lời mời.</p>
        <p v-else-if="wrongAccount" class="wk-error-line">
          Lời mời gửi tới {{ invitation.email }}, nhưng bạn đang đăng nhập bằng {{ me.email }}. Hãy đăng xuất và đăng nhập đúng tài khoản.
        </p>
        <div v-else class="wk-row">
          <button type="button" class="wk-btn" :disabled="busy" @click="accept">Chấp nhận</button>
          <button v-if="invitation.kind === 'EMAIL'" type="button" class="wk-btn wk-btn-secondary" :disabled="busy" @click="decline">Từ chối</button>
        </div>
        <p v-if="actionError" class="wk-error-line">{{ actionError }}</p>
      </template>
      <router-link to="/dashboard" class="wk-muted wk-small">Về danh sách dự án</router-link>
    </section>
  </div>
</template>
