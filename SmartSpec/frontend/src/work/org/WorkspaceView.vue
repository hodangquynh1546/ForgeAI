<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh, whUser } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { ROLE_LABELS } from '../labels'
import { useOrgLive } from './live'
import ProjectRows from './ProjectRows.vue'
import InvitePanel from '../InvitePanel.vue'
import DeleteZone from '../DeleteZone.vue'
import ExportMenu from '../ExportMenu.vue'
import '../work.css'

const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.workspaceId))
const me = ref(null)
whUser().then((u) => (me.value = u)).catch(() => {})

const ws = useResource(computed(() => `/api/workspaces/${id.value}`))
const showArchived = ref(false)
const teams = useResource(computed(() => `/api/workspaces/${id.value}/teams?archived=${showArchived.value}`))
const projects = useResource(computed(() => `/api/workspaces/${id.value}/projects`))
const members = useResource(computed(() => `/api/workspaces/${id.value}/members`))
const invite = ref(null)
useOrgLive(() => {
  ws.reload()
  teams.reload()
  projects.reload()
  members.reload()
  invite.value?.reload()
})

const workspace = computed(() => ws.data.value)
const can = (p) => !!workspace.value?.permissions.includes(p)
const inviteRoles = computed(() => [...(can('MANAGE_ADMINS') ? [{ value: 'ADMIN', label: ROLE_LABELS.ADMIN }] : []), { value: 'MEMBER', label: ROLE_LABELS.MEMBER }])

// Team mới
const teamName = ref('')
const teamError = ref(null)
async function createTeam() {
  teamError.value = null
  try {
    const team = await wh(`/api/workspaces/${id.value}/teams`, { method: 'POST', body: { name: teamName.value } })
    router.push(`/org/teams/${team.id}`)
  } catch (e) {
    teamError.value = errorMessage(e)
  }
}

// Thành viên
const memberError = ref(null)
async function run(action) {
  memberError.value = null
  try {
    await action()
  } catch (e) {
    memberError.value = errorMessage(e)
  } finally {
    members.reload()
  }
}
const changeRole = (m, role) => run(() => wh(`/api/workspaces/${id.value}/members/${m.userId}`, { method: 'PUT', body: { role } }))
const removeMember = async (m) =>
  await appConfirm(`Xóa ${m.fullName} khỏi workspace? Người này cũng sẽ rời mọi team trong workspace.`) &&
  run(() => wh(`/api/workspaces/${id.value}/members/${m.userId}`, { method: 'DELETE' }))
const canRemove = (m) => m.role !== 'OWNER' && m.userId !== me.value?.id && can(m.role === 'ADMIN' ? 'MANAGE_ADMINS' : 'MANAGE_MEMBERS')

// Cài đặt
const settings = reactive({ name: '', description: '', logoUrl: '', busy: false, msg: null })
watch(workspace, (w) => w && Object.assign(settings, { name: w.name, description: w.description ?? '', logoUrl: w.logoUrl ?? '' }), { immediate: true })
async function saveSettings() {
  settings.busy = true
  settings.msg = null
  try {
    await wh(`/api/workspaces/${id.value}`, { method: 'PUT', body: { name: settings.name, description: settings.description, logoUrl: settings.logoUrl.trim() || null } })
    ws.reload()
    settings.msg = { ok: true, text: 'Đã lưu thay đổi.' }
  } catch (e) {
    settings.msg = { ok: false, text: errorMessage(e) }
  } finally {
    settings.busy = false
  }
}

// Rời / chuyển quyền chủ sở hữu
const leaveError = ref(null)
async function leave() {
  if (!me.value || !await appConfirm(`Rời workspace ${workspace.value.name}? Bạn sẽ rời mọi team trong workspace này.`)) return
  try {
    await wh(`/api/workspaces/${id.value}/members/${me.value.id}`, { method: 'DELETE' })
    router.push('/org')
  } catch (e) {
    leaveError.value = errorMessage(e)
  }
}
const transfer = reactive({ userId: '', password: '', busy: false, msg: null })
const candidates = computed(() => (members.data.value ?? []).filter((m) => m.userId !== me.value?.id))
async function transferOwnership() {
  const target = candidates.value.find((m) => m.userId === transfer.userId)
  if (!target || !await appConfirm(`Chuyển quyền chủ sở hữu cho ${target.fullName}? Bạn sẽ trở thành Quản trị viên và không thể tự lấy lại quyền này.`)) return
  transfer.busy = true
  transfer.msg = null
  try {
    await wh(`/api/workspaces/${id.value}/transfer-ownership`, { method: 'POST', body: { userId: transfer.userId, password: transfer.password } })
    transfer.password = ''
    transfer.msg = { ok: true, text: `Đã chuyển quyền chủ sở hữu cho ${target.fullName}.` }
    ws.reload()
    members.reload()
  } catch (e) {
    transfer.msg = { ok: false, text: errorMessage(e) }
  } finally {
    transfer.busy = false
  }
}
</script>

<template>
  <div class="wk wk-page">
    <router-link to="/org" class="wk-muted wk-small">← Tổ chức</router-link>
    <div v-if="ws.error.value" class="wk-card wk-alert">{{ ws.error.value }}</div>
    <p v-else-if="!workspace" class="wk-muted">Đang tải…</p>
    <template v-else>
      <div class="wk-between">
        <div class="wk-stack" style="gap: 2px">
          <h2 style="font-size: 20px">{{ workspace.name }} <span class="wk-badge">{{ ROLE_LABELS[workspace.myRole] }}</span></h2>
          <span v-if="workspace.description" class="wk-muted">{{ workspace.description }}</span>
        </div>
        <div class="wk-row">
          <ExportMenu :options="[{ label: 'Tổng hợp dự án', path: `/api/workspaces/${workspace.id}/export/projects` }, { label: 'Thành viên', path: `/api/workspaces/${workspace.id}/export/members` }]" :print="false" />
          <router-link v-if="can('VIEW_AUDIT')" :to="`/org/workspaces/${workspace.id}/audit`" class="wk-btn wk-btn-secondary wk-btn-small">Nhật ký hoạt động</router-link>
        </div>
      </div>

      <div class="wk-two">
        <div class="wk-col">
          <section class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Team</h2>
              <label class="wk-check"><input v-model="showArchived" type="checkbox" /> Đã lưu trữ</label>
            </div>
            <p v-if="teams.error.value" class="wk-error-line">{{ teams.error.value }}</p>
            <p v-if="teams.data.value?.length === 0" class="wk-muted">{{ showArchived ? 'Không có team nào đã lưu trữ.' : 'Chưa có team nào.' }}</p>
            <router-link v-for="t in teams.data.value ?? []" :key="t.id" :to="`/org/teams/${t.id}`" class="wk-link-row">
              <div class="wk-stack" style="gap: 2px">
                <strong>{{ t.name }}</strong>
                <span class="wk-muted wk-small">{{ t.memberCount }} thành viên{{ t.myRole === 'LEAD' ? ' · bạn là trưởng nhóm' : t.myRole === 'MEMBER' ? ' · bạn là thành viên' : '' }}</span>
              </div>
              <span aria-hidden="true">›</span>
            </router-link>
            <form v-if="can('MANAGE_TEAMS') && !showArchived" class="wk-row" @submit.prevent="createTeam">
              <label class="wk-field"><span>Tạo team mới</span><input v-model="teamName" type="text" placeholder="Ví dụ: Backend Team" required maxlength="100" /></label>
              <button type="submit" class="wk-btn" style="align-self: flex-end">Tạo team</button>
            </form>
            <p v-if="teamError" class="wk-error-line">{{ teamError }}</p>
          </section>

          <section class="wk-card wk-stack">
            <h2>Dự án</h2>
            <p v-if="projects.error.value" class="wk-error-line">{{ projects.error.value }}</p>
            <p v-if="projects.data.value?.length === 0" class="wk-muted wk-prewrap">Bạn chưa thấy dự án nào. Dự án nằm trong từng team; bạn xem được dự án của team mình tham gia.</p>
            <ProjectRows v-if="projects.data.value" :projects="projects.data.value" show-team />
          </section>

          <section class="wk-card wk-stack">
            <h2>Thành viên ({{ members.data.value?.length ?? '…' }})</h2>
            <p v-if="members.error.value || memberError" class="wk-error-line">{{ members.error.value || memberError }}</p>
            <table class="wk-table">
              <thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th /></tr></thead>
              <tbody>
                <tr v-for="m in members.data.value ?? []" :key="m.userId">
                  <td>{{ m.fullName }}</td>
                  <td class="wk-muted">{{ m.email }}</td>
                  <td>
                    <select v-if="can('MANAGE_ADMINS') && m.role !== 'OWNER'" :value="m.role" aria-label="Vai trò" @change="changeRole(m, $event.target.value)">
                      <option value="ADMIN">{{ ROLE_LABELS.ADMIN }}</option>
                      <option value="MEMBER">{{ ROLE_LABELS.MEMBER }}</option>
                    </select>
                    <template v-else>{{ ROLE_LABELS[m.role] }}</template>
                  </td>
                  <td style="text-align: right"><button v-if="canRemove(m)" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="removeMember(m)">Xóa</button></td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>

        <div class="wk-col">
          <InvitePanel v-if="can('MANAGE_MEMBERS')" ref="invite" :path="`/api/workspaces/${workspace.id}/invitations`" :roles="inviteRoles" title="Mời vào workspace" />

          <section v-if="can('UPDATE_SETTINGS')" class="wk-card wk-stack">
            <h2>Cài đặt workspace</h2>
            <form class="wk-stack" @submit.prevent="saveSettings">
              <label class="wk-field"><span>Tên workspace</span><input v-model="settings.name" type="text" required maxlength="100" /></label>
              <label class="wk-field"><span>Mô tả</span><input v-model="settings.description" type="text" maxlength="1000" /></label>
              <label class="wk-field"><span>Logo URL (http/https)</span><input v-model="settings.logoUrl" type="text" inputmode="url" maxlength="1024" placeholder="https://…" /></label>
              <span v-if="settings.msg" :class="settings.msg.ok ? 'wk-success' : 'wk-error-line'">{{ settings.msg.text }}</span>
              <div><button type="submit" class="wk-btn" :disabled="settings.busy">Lưu</button></div>
            </form>
          </section>

          <section v-if="workspace.myRole !== 'OWNER'" class="wk-card wk-stack">
            <h2>Rời workspace</h2>
            <p v-if="leaveError" class="wk-error-line">{{ leaveError }}</p>
            <div><button type="button" class="wk-btn wk-btn-danger" @click="leave">Rời workspace</button></div>
          </section>

          <section v-if="can('TRANSFER_OWNERSHIP')" class="wk-card wk-stack">
            <h2>Chuyển quyền chủ sở hữu</h2>
            <p class="wk-muted wk-prewrap">Người nhận trở thành chủ workspace (xóa workspace, chuyển quyền, đổi vai trò quản trị viên). Bạn sẽ còn là Quản trị viên.</p>
            <p v-if="!candidates.length" class="wk-muted wk-small">Workspace chưa có thành viên nào khác.</p>
            <form v-else class="wk-stack" @submit.prevent="transferOwnership">
              <label class="wk-field">
                <span>Chủ sở hữu mới</span>
                <select v-model="transfer.userId" required>
                  <option value="">Chọn thành viên…</option>
                  <option v-for="m in candidates" :key="m.userId" :value="m.userId">{{ m.fullName }} ({{ m.email }})</option>
                </select>
              </label>
              <label class="wk-field"><span>Nhập mật khẩu của bạn để xác nhận</span><input v-model="transfer.password" type="password" autocomplete="current-password" required /></label>
              <span v-if="transfer.msg" :class="transfer.msg.ok ? 'wk-success' : 'wk-error-line'">{{ transfer.msg.text }}</span>
              <div><button type="submit" class="wk-btn wk-btn-danger" :disabled="transfer.busy || !transfer.userId || !transfer.password">Chuyển quyền</button></div>
            </form>
          </section>

          <DeleteZone
            v-if="can('DELETE_WORKSPACE')"
            title="Xóa workspace"
            :name="workspace.name"
            warning="Xóa vĩnh viễn workspace cùng toàn bộ team, dự án, công việc, tài liệu, cuộc họp và trao đổi bên trong. Không thể khôi phục. Dự án tương ứng bên Đặc tả sẽ vào thùng rác."
            :path="`/api/workspaces/${workspace.id}`"
            @deleted="router.push('/org')"
          />
        </div>
      </div>
    </template>
  </div>
</template>
