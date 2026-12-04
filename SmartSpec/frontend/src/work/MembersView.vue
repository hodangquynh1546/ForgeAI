<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { wh } from './client'
import { errorMessage } from './errors'
import { useResource } from './useResource'
import { useWork } from './context'
import { PROJECT_ROLE_LABELS, PROJECT_ROLES } from './labels'
import InvitePanel from './InvitePanel.vue'

const ROLE_OPTIONS = PROJECT_ROLES.map((value) => ({ value, label: PROJECT_ROLE_LABELS[value] }))

const router = useRouter()
const { whId, project, members, can, me, reloadMembers, reloadProject, bump } = useWork()
const canManage = computed(() => can('MANAGE_MEMBERS'))
const memberPath = (userId) => `/api/projects/${whId.value}/members/${userId}`
const error = ref(null)

async function run(action) {
  error.value = null
  try {
    await action()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    reloadMembers()
    reloadProject()
    bump()
  }
}

/** Đổi vai trò: mỗi lần tick là lưu ngay, phải còn ít nhất một vai trò; vai trò một người giữ thì hỏi trước khi chuyển. */
async function toggleRole(member, role, on) {
  const next = on ? [...member.roles, role] : member.roles.filter((r) => r !== role)
  if (next.length === 0) return
  const holder = on ? members.value.find((h) => h.userId !== member.userId && h.roles.includes(role)) : null
  if (holder && ['PROJECT_MANAGER', 'SCRUM_MASTER'].includes(role) && !await appConfirm(`${PROJECT_ROLE_LABELS[role]} hiện là ${holder.fullName}. Chuyển vai trò này sang ${member.fullName}?`)) return
  run(() => wh(memberPath(member.userId), { method: 'PUT', body: { roles: next } }))
}
const removeMember = async (m) => await appConfirm(`Xóa ${m.fullName} khỏi dự án?`) && run(() => wh(memberPath(m.userId), { method: 'DELETE' }))

// Thêm người đã có trong workspace
const { data: workspaceMembers } = useResource(computed(() => (canManage.value && project.value ? `/api/workspaces/${project.value.workspaceId}/members` : null)))
const candidates = computed(() => (workspaceMembers.value ?? []).filter((wm) => !(members.value ?? []).some((m) => m.userId === wm.userId)))
const addUserId = ref('')
const addRole = ref('DEVELOPER')
const add = () =>
  run(async () => {
    await wh(`/api/projects/${whId.value}/members`, { method: 'POST', body: { userId: addUserId.value, role: addRole.value } })
    addUserId.value = ''
  })

async function leave() {
  if (!me.value || !await appConfirm(`Rời dự án ${project.value.name}?`)) return
  try {
    await wh(memberPath(me.value.id), { method: 'DELETE' })
    router.push('/dashboard')
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<template>
  <div class="wk-stack">
    <section class="wk-card wk-stack">
      <h2>Thành viên dự án ({{ members?.length ?? '…' }})</h2>
      <p class="wk-muted wk-small wk-prewrap">Một thành viên có thể giữ nhiều vai trò (quyền cộng dồn). Project Manager và Scrum Master chỉ có một người: gán cho người khác thì người đang giữ được chuyển sang vai trò còn lại (hoặc Developer).</p>
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <table class="wk-table">
        <thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th /></tr></thead>
        <tbody>
          <tr v-for="m in members ?? []" :key="m.userId">
            <td>{{ m.fullName }}</td>
            <td class="wk-muted">{{ m.email }}</td>
            <td>
              <details v-if="canManage" class="wk-roles">
                <summary>{{ m.roles.map((r) => PROJECT_ROLE_LABELS[r]).join(', ') }}</summary>
                <div>
                  <label v-for="role in PROJECT_ROLES" :key="role" class="wk-check" style="color: var(--text)">
                    <input type="checkbox" :checked="m.roles.includes(role)" @change="toggleRole(m, role, $event.target.checked)" /> {{ PROJECT_ROLE_LABELS[role] }}
                  </label>
                </div>
              </details>
              <template v-else>{{ m.roles.map((r) => PROJECT_ROLE_LABELS[r]).join(', ') }}</template>
            </td>
            <td style="text-align: right">
              <button v-if="canManage && m.userId !== me?.id" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="removeMember(m)">Xóa</button>
            </td>
          </tr>
        </tbody>
      </table>

      <template v-if="canManage && members">
        <p v-if="!candidates.length" class="wk-muted wk-small">Mọi thành viên workspace đã ở trong dự án. Người chưa ở trong workspace: dùng mục "Mời người mới vào dự án" bên dưới.</p>
        <form v-else class="wk-row" @submit.prevent="add">
          <label class="wk-field">
            <span>Thêm thành viên từ workspace</span>
            <select v-model="addUserId" required>
              <option value="">Chọn người…</option>
              <option v-for="c in candidates" :key="c.userId" :value="c.userId">{{ c.fullName }} ({{ c.email }})</option>
            </select>
          </label>
          <select v-model="addRole" aria-label="Vai trò" style="align-self: flex-end"><option v-for="r in PROJECT_ROLES" :key="r" :value="r">{{ PROJECT_ROLE_LABELS[r] }}</option></select>
          <button type="submit" class="wk-btn" style="align-self: flex-end">Thêm</button>
        </form>
      </template>
      <div v-if="project.myRole"><button type="button" class="wk-btn wk-btn-danger" @click="leave">Rời dự án</button></div>
    </section>
    <InvitePanel
      v-if="canManage"
      :path="`/api/projects/${whId}/invitations`"
      :roles="ROLE_OPTIONS"
      title="Mời người mới vào dự án"
      hint="Mời bằng email hoặc liên kết, kể cả người chưa có trong workspace. Họ sẽ vào workspace với vai trò thành viên và vào dự án với vai trò bạn chọn."
    />
  </div>
</template>
