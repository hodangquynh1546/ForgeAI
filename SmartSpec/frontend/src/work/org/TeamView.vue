<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh, whUser } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { forgetProjectMap, smartspecProjectOf } from '../projectMap'
import { METHODOLOGY_LABELS, TEAM_ROLE_LABELS } from '../labels'
import { useOrgLive } from './live'
import ProjectRows from './ProjectRows.vue'
import InvitePanel from '../InvitePanel.vue'
import DeleteZone from '../DeleteZone.vue'
import ExportMenu from '../ExportMenu.vue'
import '../work.css'

const TEAM_ROLE_OPTIONS = [
  { value: 'LEAD', label: TEAM_ROLE_LABELS.LEAD },
  { value: 'MEMBER', label: TEAM_ROLE_LABELS.MEMBER },
]
const route = useRoute()
const router = useRouter()
const id = computed(() => String(route.params.teamId))
const me = ref(null)
whUser().then((u) => (me.value = u)).catch(() => {})

const res = useResource(computed(() => `/api/teams/${id.value}`))
const projects = useResource(computed(() => `/api/teams/${id.value}/projects`))
const members = useResource(computed(() => `/api/teams/${id.value}/members`))
const team = computed(() => res.data.value)
const wsMembers = useResource(computed(() => (team.value ? `/api/workspaces/${team.value.workspaceId}/members` : null)))
const invite = ref(null)
useOrgLive(() => {
  res.reload()
  projects.reload()
  members.reload()
  wsMembers.reload()
  invite.value?.reload()
})
const canManage = computed(() => !!team.value?.permissions.includes('MANAGE_MEMBERS') && !team.value?.archived)
const canCreateProject = computed(() => !!team.value?.permissions.includes('MANAGE_PROJECTS') && !team.value?.archived)

// Tạo dự án trong team: tạo bên Công việc, ForgeBridge tạo dự án Đặc tả tương ứng rồi mở nó.
const creating = ref(false)
const np = reactive({ key: '', name: '', methodology: 'SCRUM', startDate: '', endDate: '', busy: false, error: null, waiting: false })
async function createProject() {
  np.busy = true
  np.error = null
  try {
    const p = await wh(`/api/teams/${id.value}/projects`, {
      method: 'POST',
      body: { key: np.key, name: np.name, methodology: np.methodology, startDate: np.startDate || null, endDate: np.endDate || null },
    })
    np.waiting = true
    forgetProjectMap()
    // ForgeBridge nhận webhook và tạo dự án bên Đặc tả trong vài giây: chờ tối đa ~30 giây.
    for (let i = 0; i < 10; i++) {
      const ss = await smartspecProjectOf(p.id)
      if (ss) return router.push(`/project/${ss}/work`)
      await new Promise((r) => setTimeout(r, 3000))
    }
    np.error = 'Đã tạo dự án nhưng phần Đặc tả chưa sẵn sàng. Dự án sẽ xuất hiện trong danh sách dự án sau ít phút.'
    projects.reload()
  } catch (e) {
    np.error = errorMessage(e)
  } finally {
    np.busy = false
    np.waiting = false
  }
}

// Thành viên
const memberError = ref(null)
const memberPath = (userId) => `/api/teams/${id.value}/members/${userId}`
async function run(action) {
  memberError.value = null
  try {
    await action()
  } catch (e) {
    memberError.value = errorMessage(e)
  } finally {
    members.reload()
    res.reload()
  }
}
const changeRole = (m, role) => run(() => wh(memberPath(m.userId), { method: 'PUT', body: { role } }))
const removeMember = async (m) => await appConfirm(`Xóa ${m.fullName} khỏi team?`) && run(() => wh(memberPath(m.userId), { method: 'DELETE' }))
const candidates = computed(() => (wsMembers.data.value ?? []).filter((wm) => !(members.data.value ?? []).some((m) => m.userId === wm.userId)))
const add = reactive({ userId: '', role: 'MEMBER' })
const addMember = () =>
  run(async () => {
    await wh(`/api/teams/${id.value}/members`, { method: 'POST', body: { userId: add.userId, role: add.role } })
    add.userId = ''
  })
async function leave() {
  if (!me.value || !await appConfirm(`Rời team ${team.value.name}?`)) return
  try {
    await wh(memberPath(me.value.id), { method: 'DELETE' })
    router.push(`/org/workspaces/${team.value.workspaceId}`)
  } catch (e) {
    memberError.value = errorMessage(e)
  }
}

// Cài đặt + lưu trữ
const settings = reactive({ name: '', description: '', msg: null })
watch(team, (t) => t && Object.assign(settings, { name: t.name, description: t.description ?? '' }), { immediate: true })
async function settingsRun(action, success) {
  settings.msg = null
  try {
    await action()
    res.reload()
    settings.msg = { ok: true, text: success }
  } catch (e) {
    settings.msg = { ok: false, text: errorMessage(e) }
  }
}
const saveSettings = () => settingsRun(() => wh(`/api/teams/${id.value}`, { method: 'PUT', body: { name: settings.name, description: settings.description } }), 'Đã lưu thay đổi.')
async function toggleArchive() {
  if (team.value.archived) return settingsRun(() => wh(`/api/teams/${id.value}/unarchive`, { method: 'POST' }), 'Đã khôi phục team.')
  if (await appConfirm('Lưu trữ team này? Team sẽ chuyển sang chế độ chỉ xem.')) settingsRun(() => wh(`/api/teams/${id.value}/archive`, { method: 'POST' }), 'Đã lưu trữ team.')
}
</script>

<template>
  <div class="wk wk-page">
    <router-link v-if="team" :to="`/org/workspaces/${team.workspaceId}`" class="wk-muted wk-small">← Về workspace</router-link>
    <div v-if="res.error.value" class="wk-card wk-alert">{{ res.error.value }} <router-link to="/org">Về Tổ chức</router-link></div>
    <p v-else-if="!team" class="wk-muted">Đang tải…</p>
    <template v-else>
      <div class="wk-between">
        <div class="wk-stack" style="gap: 2px">
          <h2 style="font-size: 20px">
            {{ team.name }} <span v-if="team.archived" class="wk-badge">Đã lưu trữ</span> <span v-if="team.myRole" class="wk-badge">{{ TEAM_ROLE_LABELS[team.myRole] }}</span>
          </h2>
          <span v-if="team.description" class="wk-muted">{{ team.description }}</span>
        </div>
        <ExportMenu :options="[{ label: 'Tổng hợp dự án của team', path: `/api/teams/${team.id}/export/projects` }]" :print="false" />
      </div>
      <div v-if="team.archived" class="wk-card wk-info">Team đã được lưu trữ: chỉ xem, không thể thay đổi thành viên.</div>

      <div class="wk-two">
        <div class="wk-col">
          <section class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Dự án</h2>
              <button v-if="canCreateProject" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="creating = !creating">{{ creating ? 'Đóng' : 'Tạo dự án' }}</button>
            </div>
            <form v-if="creating" class="wk-stack" @submit.prevent="createProject">
              <div class="wk-row">
                <label class="wk-field" style="flex: 0 0 150px">
                  <span>Mã dự án</span>
                  <input :value="np.key" type="text" placeholder="ECOM" required minlength="2" maxlength="10" pattern="[A-Za-z][A-Za-z0-9]{1,9}" title="2-10 chữ cái hoặc số, bắt đầu bằng chữ cái" @input="np.key = $event.target.value.toUpperCase()" />
                </label>
                <label class="wk-field"><span>Tên dự án</span><input v-model="np.name" type="text" required maxlength="100" /></label>
              </div>
              <div class="wk-row">
                <label class="wk-field">
                  <span>Phương pháp</span>
                  <select v-model="np.methodology"><option v-for="(label, value) in METHODOLOGY_LABELS" :key="value" :value="value">{{ label }}</option></select>
                </label>
                <label class="wk-field"><span>Bắt đầu</span><input v-model="np.startDate" type="date" /></label>
                <label class="wk-field"><span>Kết thúc</span><input v-model="np.endDate" type="date" :min="np.startDate || undefined" /></label>
              </div>
              <p class="wk-muted wk-small wk-prewrap">Mã dự án không đổi được sau khi tạo vì dùng làm mã công việc (ví dụ ECOM-12). Dự án có cả phần Đặc tả và Công việc.</p>
              <p v-if="np.error" class="wk-error-line">{{ np.error }}</p>
              <div><button type="submit" class="wk-btn" :disabled="np.busy">{{ np.waiting ? 'Đang chuẩn bị dự án…' : 'Tạo dự án' }}</button></div>
            </form>
            <p v-if="projects.error.value" class="wk-error-line">{{ projects.error.value }}</p>
            <p v-if="projects.data.value?.length === 0 && !creating" class="wk-muted">Team chưa có dự án nào.</p>
            <ProjectRows v-if="projects.data.value" :projects="projects.data.value" />
          </section>

          <section class="wk-card wk-stack">
            <h2>Thành viên team ({{ members.data.value?.length ?? '…' }})</h2>
            <p v-if="members.error.value || memberError" class="wk-error-line">{{ members.error.value || memberError }}</p>
            <table class="wk-table">
              <thead><tr><th>Họ tên</th><th>Email</th><th>Vai trò</th><th /></tr></thead>
              <tbody>
                <tr v-for="m in members.data.value ?? []" :key="m.userId">
                  <td>{{ m.fullName }}</td>
                  <td class="wk-muted">{{ m.email }}</td>
                  <td>
                    <select v-if="canManage" :value="m.role" aria-label="Vai trò" @change="changeRole(m, $event.target.value)">
                      <option v-for="r in TEAM_ROLE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
                    </select>
                    <template v-else>{{ TEAM_ROLE_LABELS[m.role] }}</template>
                  </td>
                  <td style="text-align: right">
                    <button v-if="canManage && m.userId !== me?.id" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="removeMember(m)">Xóa</button>
                  </td>
                </tr>
              </tbody>
            </table>
            <template v-if="canManage && members.data.value">
              <p v-if="!candidates.length" class="wk-muted wk-small">Mọi thành viên workspace đều đã ở trong team. Người ngoài workspace: hãy gửi lời mời.</p>
              <form v-else class="wk-row" @submit.prevent="addMember">
                <label class="wk-field">
                  <span>Thêm thành viên từ workspace</span>
                  <select v-model="add.userId" required>
                    <option value="">Chọn người…</option>
                    <option v-for="c in candidates" :key="c.userId" :value="c.userId">{{ c.fullName }} ({{ c.email }})</option>
                  </select>
                </label>
                <select v-model="add.role" aria-label="Vai trò" style="align-self: flex-end"><option v-for="r in TEAM_ROLE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option></select>
                <button type="submit" class="wk-btn" style="align-self: flex-end">Thêm</button>
              </form>
            </template>
            <div v-if="team.myRole"><button type="button" class="wk-btn wk-btn-danger" @click="leave">Rời team</button></div>
          </section>
        </div>

        <div class="wk-col">
          <InvitePanel
            v-if="canManage"
            ref="invite"
            :path="`/api/teams/${team.id}/invitations`"
            :roles="TEAM_ROLE_OPTIONS"
            title="Mời vào team"
            hint="Người chưa ở trong workspace sẽ được thêm vào workspace với vai trò Thành viên."
          />
          <section v-if="team.permissions.includes('UPDATE_TEAM')" class="wk-card wk-stack">
            <h2>Cài đặt team</h2>
            <form v-if="!team.archived" class="wk-stack" @submit.prevent="saveSettings">
              <label class="wk-field"><span>Tên team</span><input v-model="settings.name" type="text" required maxlength="100" /></label>
              <label class="wk-field"><span>Mô tả</span><input v-model="settings.description" type="text" maxlength="1000" /></label>
              <div><button type="submit" class="wk-btn">Lưu</button></div>
            </form>
            <span v-if="settings.msg" :class="settings.msg.ok ? 'wk-success' : 'wk-error-line'">{{ settings.msg.text }}</span>
            <div><button type="button" class="wk-btn wk-btn-secondary" @click="toggleArchive">{{ team.archived ? 'Khôi phục team' : 'Lưu trữ team' }}</button></div>
          </section>
          <DeleteZone
            v-if="team.permissions.includes('DELETE_TEAM')"
            title="Xóa team"
            :name="team.name"
            warning="Xóa vĩnh viễn team cùng toàn bộ dự án của team (công việc, sprint, tài liệu, cuộc họp, trao đổi). Không thể khôi phục. Có thể dùng Lưu trữ nếu chỉ muốn ngừng làm việc."
            :path="`/api/teams/${team.id}`"
            @deleted="router.push(`/org/workspaces/${team.workspaceId}`)"
          />
        </div>
      </div>
    </template>
  </div>
</template>
