<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { wh, WhError } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { formatDay } from '../labels'
import { downloadText, formatRange, MEETING_TYPE_LABELS, REMINDER_OPTIONS, RESPONSE_LABELS } from './labels'
import MeetingForm from './MeetingForm.vue'
import WkMarkdown from '../WkMarkdown.vue'
import WkAvatar from '../WkAvatar.vue'
import RelatedDocuments from '../documents/RelatedDocuments.vue'

const route = useRoute()
const router = useRouter()
const { ssId, members, can, tick, bump, issueLink } = useWork()
const meetingId = computed(() => String(route.params.meetingId))
const { data: meeting, error, reload } = useResource(computed(() => `/api/meetings/${meetingId.value}`))
const { data: templates } = useResource('/api/meeting-templates')
watch(tick, reload)

const editing = ref(false)
const actionError = ref(null)
const cancelled = computed(() => meeting.value?.status === 'CANCELLED')
const listLink = computed(() => `/project/${ssId.value}/work/meetings`)

async function run(action) {
  actionError.value = null
  try {
    await action()
  } catch (e) {
    actionError.value = errorMessage(e)
  } finally {
    reload()
    bump()
  }
}
const toggleCancel = () => run(() => wh(`/api/meetings/${meeting.value.id}/${cancelled.value ? 'reopen' : 'cancel'}`, { method: 'POST' }))
async function remove() {
  if (!await appConfirm('Xóa cuộc họp này cùng biên bản và action item?')) return
  try {
    await wh(`/api/meetings/${meeting.value.id}`, { method: 'DELETE' })
    await router.push(listLink.value)
    bump()
  } catch (e) {
    actionError.value = errorMessage(e)
  }
}
const reminderText = computed(() => {
  const m = meeting.value
  const o = REMINDER_OPTIONS.find((x) => x.value === String(m.reminderMinutes ?? ''))
  return o ? o.label.replace('Trước ', '') : m.reminderMinutes != null ? `${m.reminderMinutes} phút` : 'Không'
})

// Trả lời lời mời
const RESPONSES = ['ACCEPTED', 'TENTATIVE', 'DECLINED']
const respond = (response) => run(() => wh(`/api/meetings/${meeting.value.id}/response`, { method: 'PUT', body: { response } }))

// Biên bản: lưu kèm baseRevision, người khác vừa lưu thì không ghi đè (MINUTES_CONFLICT)
const draft = ref(null) // { text, base }
const conflict = ref(null)
const minutesError = ref(null)
const minutesBusy = ref(false)
const template = computed(() => templates.value?.find((t) => t.type === meeting.value?.type))
async function saveMinutes() {
  minutesBusy.value = true
  minutesError.value = null
  try {
    await wh(`/api/meetings/${meeting.value.id}/minutes`, { method: 'PUT', body: { minutes: draft.value.text, baseRevision: draft.value.base } })
    draft.value = null
    conflict.value = null
    reload()
  } catch (e) {
    if (e instanceof WhError && e.code === 'MINUTES_CONFLICT') conflict.value = await wh(`/api/meetings/${meeting.value.id}`)
    else minutesError.value = errorMessage(e)
  } finally {
    minutesBusy.value = false
  }
}
function takeLatest() {
  draft.value = null
  conflict.value = null
  reload()
}
function keepMine() {
  draft.value = { ...draft.value, base: conflict.value.minutesRevision }
  conflict.value = null
}
function insertOutline() {
  draft.value.text = draft.value.text ? `${draft.value.text}\n\n${template.value.minutes}` : template.value.minutes
}
const printPage = () => window.print()

// Action items
const item = reactive({ text: '', assigneeId: '', dueDate: '' })
const toggleItem = (it) =>
  run(() =>
    wh(`/api/meeting-action-items/${it.id}`, {
      method: 'PUT',
      body: { text: it.text, assigneeId: it.assignee?.id ?? null, dueDate: it.dueDate, status: it.status === 'DONE' ? 'OPEN' : 'DONE' },
    }),
  )
const addItem = () =>
  run(async () => {
    await wh(`/api/meetings/${meeting.value.id}/action-items`, { method: 'POST', body: { text: item.text, assigneeId: item.assigneeId || null, dueDate: item.dueDate || null } })
    Object.assign(item, { text: '', assigneeId: '', dueDate: '' })
  })
const createTask = (it) => run(() => wh(`/api/meeting-action-items/${it.id}/create-task`, { method: 'POST' }))
const removeItem = async (it) => await appConfirm('Xóa action item này?') && run(() => wh(`/api/meeting-action-items/${it.id}`, { method: 'DELETE' }))
</script>

<template>
  <div class="wk-stack">
    <router-link :to="listLink" class="wk-muted wk-small">← Cuộc họp</router-link>
    <div v-if="error" class="wk-card wk-alert">{{ error }}</div>
    <p v-else-if="!meeting" class="wk-muted">Đang tải…</p>
    <template v-else>
      <div class="wk-between">
        <div class="wk-stack" style="gap: 3px">
          <div class="wk-row">
            <span class="wk-badge">{{ MEETING_TYPE_LABELS[meeting.type] }}</span>
            <span v-if="cancelled" class="wk-badge">Đã hủy</span>
            <router-link v-if="meeting.sprint" :to="`/project/${ssId}/work/sprints/${meeting.sprint.id}`" class="wk-chip">{{ meeting.sprint.name }}</router-link>
          </div>
          <h2 style="font-size: 18px" :style="cancelled ? 'text-decoration: line-through' : ''">{{ meeting.title }}</h2>
          <span class="wk-muted">{{ formatRange(meeting.startsAt, meeting.endsAt) }}</span>
        </div>
        <div v-if="meeting.canEdit && !editing" class="wk-row">
          <button type="button" class="wk-btn" @click="editing = true">Chỉnh sửa</button>
          <button type="button" class="wk-btn wk-btn-secondary" @click="toggleCancel">{{ cancelled ? 'Mở lại' : 'Hủy cuộc họp' }}</button>
          <button type="button" class="wk-btn wk-btn-danger" @click="remove">Xóa</button>
        </div>
      </div>
      <p v-if="actionError" class="wk-error-line">{{ actionError }}</p>

      <MeetingForm v-if="editing" :meeting="meeting" @saved="(editing = false), reload()" @cancel="editing = false" />
      <div v-else class="wk-two">
        <div class="wk-col">
          <section v-if="meeting.agenda || meeting.description" class="wk-card wk-stack">
            <p v-if="meeting.description" class="wk-prewrap">{{ meeting.description }}</p>
            <template v-if="meeting.agenda">
              <h2>Agenda</h2>
              <p class="wk-prewrap">{{ meeting.agenda }}</p>
            </template>
          </section>

          <section class="wk-card wk-stack">
            <div class="wk-between">
              <h2>Biên bản họp</h2>
              <div class="wk-row wk-no-print">
                <template v-if="meeting.minutes && !draft">
                  <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="printPage">Xuất PDF</button>
                  <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="downloadText(`${meeting.title} - biên bản.md`, meeting.minutes ?? '')">Tải .md</button>
                </template>
                <button v-if="meeting.canTakeNotes && !draft" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="draft = { text: meeting.minutes ?? '', base: meeting.minutesRevision }">
                  {{ meeting.minutes ? 'Sửa biên bản' : 'Ghi biên bản' }}
                </button>
              </div>
            </div>
            <template v-if="draft">
              <div v-if="conflict" class="wk-card wk-alert wk-stack" role="alert">
                <strong>Người khác vừa lưu biên bản mới hơn.</strong>
                <span>Bản của bạn chưa được lưu để tránh ghi đè mất nội dung của họ.</span>
                <div class="wk-row">
                  <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="takeLatest">Lấy bản mới nhất, bỏ thay đổi của tôi</button>
                  <button type="button" class="wk-btn wk-btn-small" @click="keepMine">Giữ bản của tôi để lưu đè</button>
                </div>
              </div>
              <textarea v-model="draft.text" rows="16" maxlength="100000" placeholder="Ghi quyết định, vấn đề phát sinh… (hỗ trợ Markdown)" aria-label="Biên bản họp" style="min-height: 260px" />
              <div class="wk-row">
                <button type="button" class="wk-btn" :disabled="minutesBusy" @click="saveMinutes">Lưu biên bản</button>
                <button type="button" class="wk-btn wk-btn-secondary" @click="(draft = null), (conflict = null)">Hủy</button>
                <button v-if="template" type="button" class="wk-btn wk-btn-secondary" @click="insertOutline">Chèn dàn ý của mẫu</button>
              </div>
              <p v-if="minutesError" class="wk-error-line">{{ minutesError }}</p>
            </template>
            <WkMarkdown v-else-if="meeting.minutes" :source="meeting.minutes" />
            <p v-else class="wk-muted wk-prewrap">Chưa có biên bản.{{ meeting.canTakeNotes ? ' Bấm "Ghi biên bản" để bắt đầu, có thể chèn dàn ý theo mẫu cuộc họp.' : '' }}</p>
          </section>

          <section class="wk-card wk-stack">
            <h2>Action items</h2>
            <p v-if="!meeting.actionItems.length" class="wk-muted">Chưa có việc nào được giao từ cuộc họp này.</p>
            <div v-for="it in meeting.actionItems" :key="it.id" class="wk-between" style="border-bottom: 1px solid var(--border); padding: 6px 0">
              <label class="wk-check" style="color: var(--text); flex: 1">
                <input type="checkbox" :checked="it.status === 'DONE'" :disabled="!meeting.canTakeNotes" :aria-label="`Hoàn thành: ${it.text}`" @change="toggleItem(it)" />
                <span :style="it.status === 'DONE' ? 'text-decoration: line-through; color: var(--muted)' : ''">{{ it.text }}</span>
              </label>
              <span class="wk-muted wk-small">
                <template v-if="it.assignee">{{ it.assignee.fullName }}</template><template v-if="it.dueDate"> · hạn {{ formatDay(it.dueDate) }}</template>
              </span>
              <div class="wk-row">
                <router-link v-if="it.issue" :to="issueLink(it.issue.id)" class="wk-badge">{{ it.issue.key }}</router-link>
                <button v-else-if="meeting.canTakeNotes && can('EDIT_ISSUES')" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="createTask(it)">Tạo công việc</button>
                <button v-if="meeting.canTakeNotes" type="button" class="wk-link" @click="removeItem(it)">Xóa</button>
              </div>
            </div>
            <form v-if="meeting.canTakeNotes" class="wk-row" @submit.prevent="addItem">
              <label class="wk-field" style="flex: 2"><span>Việc cần làm</span><input v-model="item.text" type="text" maxlength="500" required placeholder="Ví dụ: Viết test plan cho luồng thanh toán" /></label>
              <label class="wk-field">
                <span>Người phụ trách</span>
                <select v-model="item.assigneeId"><option value="">Chưa giao</option><option v-for="p in members ?? []" :key="p.userId" :value="p.userId">{{ p.fullName }}</option></select>
              </label>
              <label class="wk-field" style="flex: 0 0 150px"><span>Hạn</span><input v-model="item.dueDate" type="date" /></label>
              <button type="submit" class="wk-btn" style="align-self: flex-end" :disabled="!item.text.trim()">Thêm</button>
            </form>
          </section>
        </div>

        <div class="wk-col">
          <section class="wk-card wk-stack">
            <h2>Thông tin</h2>
            <dl class="wk-facts">
              <dt>Người tổ chức</dt><dd>{{ meeting.organizer?.fullName ?? '—' }}</dd>
              <dt>Địa điểm</dt><dd>{{ meeting.location ?? '—' }}</dd>
              <dt>Nhắc trước</dt><dd>{{ reminderText }}</dd>
            </dl>
            <a v-if="meeting.onlineLink" class="wk-btn" style="text-align: center" :href="meeting.onlineLink" target="_blank" rel="noopener noreferrer">Vào cuộc họp trực tuyến</a>
          </section>
          <section class="wk-card wk-stack">
            <h2>Người tham dự</h2>
            <div v-if="meeting.myResponse" class="wk-stack" style="gap: 6px">
              <span class="wk-muted wk-small">Bạn được mời. Bạn sẽ tham dự chứ?</span>
              <span class="wk-segmented" role="group" aria-label="Phản hồi của bạn" style="align-self: flex-start">
                <button v-for="r in RESPONSES" :key="r" type="button" :class="{ on: meeting.myResponse === r }" @click="respond(r)">{{ RESPONSE_LABELS[r] }}</button>
              </span>
            </div>
            <div v-if="meeting.organizer" class="wk-between">
              <span class="wk-row"><WkAvatar :user="meeting.organizer" /> {{ meeting.organizer.fullName }}</span>
              <span class="wk-badge">Người tổ chức</span>
            </div>
            <div v-for="a in meeting.attendees" :key="a.user?.id" class="wk-between">
              <span class="wk-row"><WkAvatar :user="a.user" /> {{ a.user?.fullName }}</span>
              <span class="wk-badge">{{ RESPONSE_LABELS[a.response] }}</span>
            </div>
            <p v-if="!meeting.attendees.length" class="wk-muted wk-small">Chưa mời ai khác.</p>
          </section>
          <RelatedDocuments target-type="MEETING" :target-id="meeting.id" />
        </div>
      </div>
    </template>
  </div>
</template>
