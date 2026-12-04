<script setup>
import { appConfirm, appPrompt } from '@/utils/dialog'
import { computed, onMounted, ref } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { apiError, fmtDate, fmtDateTime, fromNow } from './shared'

/** Dự án toàn hệ thống: tìm, lọc, xem thành viên (đổi vai trò, gỡ); đưa vào thùng rác, khôi phục, xoá vĩnh viễn (chỉ dự án đã ở thùng rác). */
const toast = useToast()
const projects = ref(null)
const failure = ref(null)
const q = ref('')
const state = ref('active')
const openId = ref(null)
const busy = ref({})

const ROLE = { owner: 'Chủ dự án', editor: 'Người chỉnh sửa', viewer: 'Người xem' }
const MEMBER_STATUS = { accepted: 'Đã tham gia', pending: 'Chờ nhận lời mời', rejected: 'Đã từ chối' }

async function load() {
  try {
    const { data } = await axiosClient.get('/api/projects/admin/all')
    projects.value = data.data
    failure.value = null
  } catch (e) {
    failure.value = apiError(e, 'Không tải được danh sách dự án')
    projects.value ??= []
  }
}
onMounted(load)

function toggleOpen(p) {
  openId.value = openId.value === p.id ? null : p.id
}
const changeRole = (p, m, role) => act(p, () => axiosClient.patch(`/api/admin/projects/${p.id}/members/${m.id}`, { role }), 'Đã đổi vai trò')
const removeMember = async (p, m) =>
  (await appConfirm(`Gỡ ${m.name || m.email} khỏi dự án "${p.name}"? Người này không mở được dự án nữa.`, { confirmLabel: 'Gỡ', danger: true })) &&
  act(p, () => axiosClient.delete(`/api/admin/projects/${p.id}/members/${m.id}`), 'Đã gỡ khỏi dự án')

const counts = computed(() => ({
  active: (projects.value ?? []).filter((p) => !p.isTrashed).length,
  trashed: (projects.value ?? []).filter((p) => p.isTrashed).length,
}))
const shown = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return (projects.value ?? []).filter(
    (p) =>
      (state.value === 'all' || (state.value === 'trashed') === p.isTrashed) &&
      (!needle || `${p.name} ${p.description ?? ''} ${p.owner?.name ?? ''} ${p.owner?.email ?? ''}`.toLowerCase().includes(needle)),
  )
})

async function act(p, fn, ok) {
  busy.value[p.id] = true
  try {
    await fn()
    toast.success(ok)
    await load()
  } catch (e) {
    toast.error(apiError(e))
  } finally {
    busy.value[p.id] = false
  }
}
const trash = async (p) => await appConfirm(`Đưa "${p.name}" vào thùng rác? Thành viên không mở được dự án; dự án Công việc chuyển sang chỉ đọc. Có thể khôi phục.`) &&
  act(p, () => axiosClient.post(`/api/admin/projects/${p.id}/trash`), 'Đã đưa vào thùng rác')
const restore = (p) => act(p, () => axiosClient.post(`/api/admin/projects/${p.id}/restore`), 'Đã khôi phục dự án')
const purge = async (p) => {
  const typed = await appPrompt(`Xoá "${p.name}" cùng toàn bộ dữ liệu (đặc tả, phiên bản, test case, nhật ký…). Không hoàn tác được.`, { title: 'Xoá vĩnh viễn dự án', label: 'Gõ tên dự án để xác nhận', placeholder: p.name, danger: true, confirmLabel: 'Xoá vĩnh viễn' })
  if (typed === null) return
  if (typed.trim() !== p.name) return toast.error('Tên không khớp, chưa xoá')
  act(p, () => axiosClient.delete(`/api/admin/projects/${p.id}`), 'Đã xoá vĩnh viễn')
}
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Dự án</h1>
      <p>Mọi dự án trong hệ thống, chủ sở hữu và thành viên.</p>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <div class="ad-toolbar">
    <div class="wk-tabs" role="group" aria-label="Lọc dự án">
      <a href="#" :class="{ active: state === 'active' }" @click.prevent="state = 'active'">Đang dùng ({{ counts.active }})</a>
      <a href="#" :class="{ active: state === 'trashed' }" @click.prevent="state = 'trashed'">Thùng rác ({{ counts.trashed }})</a>
      <a href="#" :class="{ active: state === 'all' }" @click.prevent="state = 'all'">Tất cả</a>
    </div>
    <input v-model="q" type="search" placeholder="Tìm theo tên dự án hoặc chủ sở hữu…" aria-label="Tìm dự án" />
    <span class="ad-count">{{ shown.length }} dự án</span>
  </div>

  <div class="ad-table-wrap">
    <table class="ad-table">
      <thead>
        <tr>
          <th>Dự án</th>
          <th>Chủ sở hữu</th>
          <th class="num">Thành viên</th>
          <th>Ngôn ngữ</th>
          <th>Tạo</th>
          <th>Cập nhật</th>
          <th class="actions"></th>
        </tr>
      </thead>
      <tbody>
        <tr v-if="projects === null"><td colspan="7" class="ad-empty">Đang tải…</td></tr>
        <tr v-else-if="!shown.length"><td colspan="7" class="ad-empty">Không có dự án nào.</td></tr>
        <template v-for="p in shown" :key="p.id">
          <tr>
            <td>
              <button type="button" class="ad-person" style="background: none; border: none; padding: 0; cursor: pointer; text-align: left" :aria-expanded="openId === p.id" @click="toggleOpen(p)">
                <div>
                  <strong>{{ p.name }} <span v-if="p.isTrashed" class="ad-pill bad">Thùng rác</span></strong>
                  <small>{{ p.description || 'Không có mô tả' }}</small>
                </div>
              </button>
            </td>
            <td>
              <div v-if="p.owner" class="ad-person"><div><strong>{{ p.owner.name || '—' }}</strong><small>{{ p.owner.email }}</small></div></div>
              <span v-else class="ad-pill warn">Không còn chủ</span>
            </td>
            <td class="num">{{ p.acceptedMembers }}<span v-if="p.pendingMembers" class="wk-muted"> +{{ p.pendingMembers }} chờ</span></td>
            <td>{{ p.language || '—' }}</td>
            <td>{{ fmtDate(p.createdAt) }}</td>
            <td :title="fmtDateTime(p.updatedAt)">{{ fromNow(p.updatedAt) }}</td>
            <td class="actions">
              <button v-if="!p.isTrashed" class="ad-icon-btn danger" type="button" title="Đưa vào thùng rác" :disabled="busy[p.id]" @click="trash(p)"><span class="material-symbols-outlined">delete</span></button>
              <template v-else>
                <button class="ad-icon-btn" type="button" title="Khôi phục" :disabled="busy[p.id]" @click="restore(p)"><span class="material-symbols-outlined">restore_from_trash</span></button>
                <button class="ad-icon-btn danger" type="button" title="Xoá vĩnh viễn" :disabled="busy[p.id]" @click="purge(p)"><span class="material-symbols-outlined">delete_forever</span></button>
              </template>
            </td>
          </tr>
          <tr v-if="openId === p.id">
            <td colspan="7">
              <p v-if="p.isTrashed && p.trashedAt" class="wk-small wk-muted" style="margin: 0 0 6px">Vào thùng rác {{ fmtDateTime(p.trashedAt) }}</p>
              <table class="ad-table" style="background: var(--sunken); border-radius: 8px">
                <thead><tr><th>Thành viên</th><th>Vai trò</th><th>Trạng thái</th><th class="actions"></th></tr></thead>
                <tbody>
                  <tr v-for="m in p.members" :key="String(m.id)">
                    <td><div class="ad-person"><div><strong>{{ m.name || '—' }}</strong><small>{{ m.email || 'Tài khoản đã xoá' }}</small></div></div></td>
                    <td>
                      <select v-if="m.role !== 'owner' && !p.isTrashed" :value="m.role" :disabled="busy[p.id]" aria-label="Vai trò" @change="changeRole(p, m, $event.target.value)">
                        <option value="editor">Người chỉnh sửa</option>
                        <option value="viewer">Người xem</option>
                      </select>
                      <template v-else>{{ ROLE[m.role] ?? m.role }}</template>
                    </td>
                    <td>{{ MEMBER_STATUS[m.status] ?? m.status }}</td>
                    <td class="actions">
                      <button v-if="m.role !== 'owner' && !p.isTrashed" class="ad-icon-btn danger" type="button" title="Gỡ khỏi dự án" :disabled="busy[p.id]" @click="removeMember(p, m)"><span class="material-symbols-outlined">person_remove</span></button>
                    </td>
                  </tr>
                </tbody>
              </table>
              <p class="wk-small wk-muted" style="margin: 6px 0 0">Thành viên do chủ dự án mời và người được mời tự nhận lời mời (trong giới hạn số dự án của tài khoản). Quản trị viên đổi vai trò hoặc gỡ thành viên ở đây.</p>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>
