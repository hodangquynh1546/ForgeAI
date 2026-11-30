<script setup>
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { wh } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { forgetProjectMap } from '../projectMap'
import { invitationRoleLabel, ROLE_LABELS } from '../labels'
import { useOrgLive } from './live'
import '../work.css'

/**
 * Tổ chức: lời mời đang chờ, workspace (của bạn / được mời), tạo workspace, team (của bạn / được mời).
 * Gộp các trang Workspaces + Teams của WorkHub.
 */
const router = useRouter()
const workspaces = useResource('/api/workspaces')
const teams = useResource('/api/me/teams')
const invitations = useResource('/api/me/invitations')
useOrgLive(() => {
  workspaces.reload()
  teams.reload()
  invitations.reload()
})

const owned = computed(() => (workspaces.data.value ?? []).filter((w) => w.myRole === 'OWNER'))
const joined = computed(() => (workspaces.data.value ?? []).filter((w) => w.myRole !== 'OWNER'))
const myTeams = computed(() => (teams.data.value ?? []).filter((t) => t.mine))
const invitedTeams = computed(() => (teams.data.value ?? []).filter((t) => !t.mine))
const workspaceName = (id) => workspaces.data.value?.find((w) => w.id === id)?.name

// Trả lời lời mời
const inviteError = ref(null)
async function respond(inv, accept) {
  inviteError.value = null
  try {
    if (accept) {
      const r = await wh(`/api/me/invitations/${inv.id}/accept`, { method: 'POST' })
      forgetProjectMap()
      router.push(r.teamId ? `/org/teams/${r.teamId}` : `/org/workspaces/${r.workspaceId}`)
    } else {
      await wh(`/api/me/invitations/${inv.id}/decline`, { method: 'POST' })
      invitations.reload()
    }
  } catch (e) {
    inviteError.value = errorMessage(e)
  }
}

// Tạo workspace
const form = reactive({ name: '', description: '', busy: false, error: null })
async function create() {
  form.busy = true
  form.error = null
  try {
    const ws = await wh('/api/workspaces', { method: 'POST', body: { name: form.name, description: form.description } })
    router.push(`/org/workspaces/${ws.id}`)
  } catch (e) {
    form.error = errorMessage(e)
    form.busy = false
  }
}
</script>

<template>
  <div class="wk wk-page">
    <div class="wk-between">
      <h2 style="font-size: 20px">Tổ chức</h2>
      <div class="wk-row">
        <router-link to="/org/activity" class="wk-btn wk-btn-secondary wk-btn-small">Hoạt động của tôi</router-link>
        <router-link to="/dashboard" class="wk-muted wk-small">← Danh sách dự án</router-link>
      </div>
    </div>
    <p class="wk-muted wk-prewrap">Workspace là tổ chức của bạn; mỗi workspace có các team, mỗi team có các dự án. Quyền trên dự án đi theo vai trò trong workspace, team và dự án.</p>

    <section v-if="invitations.data.value?.length" class="wk-card wk-stack">
      <h2>Lời mời dành cho bạn</h2>
      <p v-if="inviteError" class="wk-error-line">{{ inviteError }}</p>
      <div v-for="inv in invitations.data.value" :key="inv.id" class="wk-between">
        <div class="wk-stack" style="gap: 2px">
          <strong>{{ inv.projectName ? `Dự án ${inv.projectName} · ` : '' }}{{ inv.teamName ? `Team ${inv.teamName} · ${inv.workspaceName}` : inv.workspaceName }}</strong>
          <span class="wk-muted wk-small">{{ inv.invitedByName }} mời bạn làm {{ invitationRoleLabel(inv.teamId, inv.role, inv.projectId).toLowerCase() }}</span>
        </div>
        <div class="wk-row">
          <button type="button" class="wk-btn wk-btn-small" @click="respond(inv, true)">Chấp nhận</button>
          <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="respond(inv, false)">Từ chối</button>
        </div>
      </div>
    </section>

    <div class="wk-two">
      <div class="wk-col">
        <section class="wk-card wk-stack">
          <h2>Workspace của bạn</h2>
          <p v-if="workspaces.error.value" class="wk-error-line">{{ workspaces.error.value }}</p>
          <p v-if="!workspaces.data.value && !workspaces.error.value" class="wk-muted">Đang tải…</p>
          <p v-if="workspaces.data.value && !owned.length" class="wk-muted">Bạn chưa tạo workspace nào.</p>
          <router-link v-for="ws in owned" :key="ws.id" :to="`/org/workspaces/${ws.id}`" class="wk-link-row">
            <div class="wk-stack" style="gap: 2px"><strong>{{ ws.name }}</strong><span v-if="ws.description" class="wk-muted wk-small">{{ ws.description }}</span></div>
            <span class="wk-badge">{{ ROLE_LABELS[ws.myRole] }}</span>
          </router-link>
          <template v-if="joined.length">
            <h3 style="margin-top: 6px">Workspace được mời</h3>
            <router-link v-for="ws in joined" :key="ws.id" :to="`/org/workspaces/${ws.id}`" class="wk-link-row">
              <div class="wk-stack" style="gap: 2px"><strong>{{ ws.name }}</strong><span v-if="ws.description" class="wk-muted wk-small">{{ ws.description }}</span></div>
              <span class="wk-badge">{{ ROLE_LABELS[ws.myRole] }}</span>
            </router-link>
          </template>
        </section>

        <section class="wk-card wk-stack">
          <h2>Team của bạn</h2>
          <p v-if="teams.data.value && !teams.data.value.length" class="wk-muted">Bạn chưa có team nào. Khi tạo hoặc được mời vào một team, nó sẽ hiện ở đây.</p>
          <router-link v-for="t in myTeams" :key="t.id" :to="`/org/teams/${t.id}`" class="wk-link-row">
            <div class="wk-stack" style="gap: 2px">
              <strong>{{ t.name }}</strong>
              <span class="wk-muted wk-small">{{ workspaceName(t.workspaceId) ? `${workspaceName(t.workspaceId)} · ` : '' }}{{ t.memberCount }} thành viên{{ t.myRole === 'LEAD' ? ' · bạn là trưởng nhóm' : t.myRole === 'MEMBER' ? ' · bạn là thành viên' : '' }}</span>
            </div>
            <span aria-hidden="true">›</span>
          </router-link>
          <template v-if="invitedTeams.length">
            <h3 style="margin-top: 6px">Team được mời</h3>
            <router-link v-for="t in invitedTeams" :key="t.id" :to="`/org/teams/${t.id}`" class="wk-link-row">
              <div class="wk-stack" style="gap: 2px">
                <strong>{{ t.name }}</strong>
                <span class="wk-muted wk-small">{{ workspaceName(t.workspaceId) ? `${workspaceName(t.workspaceId)} · ` : '' }}{{ t.memberCount }} thành viên</span>
              </div>
              <span aria-hidden="true">›</span>
            </router-link>
          </template>
        </section>
      </div>

      <section class="wk-card wk-stack">
        <h2>Tạo workspace mới</h2>
        <form class="wk-stack" @submit.prevent="create">
          <label class="wk-field"><span>Tên workspace</span><input v-model="form.name" type="text" required maxlength="100" /></label>
          <label class="wk-field"><span>Mô tả (không bắt buộc)</span><input v-model="form.description" type="text" maxlength="1000" /></label>
          <p v-if="form.error" class="wk-error-line">{{ form.error }}</p>
          <div><button type="submit" class="wk-btn" :disabled="form.busy || !form.name.trim()">Tạo workspace</button></div>
        </form>
      </section>
    </div>
  </div>
</template>
