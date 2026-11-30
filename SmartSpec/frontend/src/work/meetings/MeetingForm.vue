<script setup>
import { computed, reactive, ref } from 'vue'
import { wh } from '../client'
import { errorMessage } from '../errors'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { fromLocalInput, MEETING_TYPE_LABELS, MEETING_TYPES, REMINDER_OPTIONS, toLocalInput } from './labels'

/** Lên lịch cuộc họp (mẫu chọn loại, độ dài, agenda) hoặc sửa cuộc họp có sẵn. */
const props = defineProps({ meeting: { type: Object, default: null } })
const emit = defineEmits(['saved', 'cancel'])
const { whId, members, me } = useWork()
const { data: templates } = useResource('/api/meeting-templates')
const { data: sprints } = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/sprints` : null)))

function nextHour() {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 1)
  return toLocalInput(d.toISOString())
}
const addMinutes = (local, minutes) => toLocalInput(new Date(new Date(local).getTime() + minutes * 60_000).toISOString())

const m = props.meeting
const f = reactive(
  m
    ? {
        type: m.type,
        title: m.title,
        start: toLocalInput(m.startsAt),
        end: toLocalInput(m.endsAt),
        sprintId: m.sprint?.id ?? '',
        organizerId: m.organizer?.id ?? '',
        attendeeIds: m.attendees.flatMap((a) => (a.user ? [a.user.id] : [])),
        location: m.location ?? '',
        onlineLink: m.onlineLink ?? '',
        agenda: m.agenda ?? '',
        description: m.description ?? '',
        reminder: m.reminderMinutes?.toString() ?? '',
      }
    : { type: 'GENERAL', title: '', start: nextHour(), end: addMinutes(nextHour(), 30), sprintId: '', organizerId: '', attendeeIds: [], location: '', onlineLink: '', agenda: '', description: '', reminder: '15' },
)
const error = ref(null)
const busy = ref(false)

function applyTemplate(type) {
  const t = templates.value?.find((x) => x.type === type)
  f.type = type
  if (!t || m) return
  f.agenda = t.agenda
  f.end = addMinutes(f.start, t.durationMinutes)
  if (!f.title.trim()) f.title = t.name
}
function changeStart(value) {
  // Giữ độ dài cuộc họp khi dời giờ bắt đầu.
  const length = new Date(f.end).getTime() - new Date(f.start).getTime()
  f.start = value
  if (length > 0) f.end = addMinutes(value, length / 60_000)
}
const organizer = computed(() => f.organizerId || m?.organizer?.id || me.value?.id)
function toggleAttendee(id, on) {
  f.attendeeIds = on ? [...f.attendeeIds, id] : f.attendeeIds.filter((x) => x !== id)
}

async function submit() {
  busy.value = true
  error.value = null
  const body = {
    title: f.title,
    type: f.type,
    sprintId: f.sprintId || null,
    organizerId: f.organizerId || null,
    startsAt: fromLocalInput(f.start),
    endsAt: fromLocalInput(f.end),
    location: f.location || null,
    onlineLink: f.onlineLink || null,
    agenda: f.agenda || null,
    description: f.description || null,
    reminderMinutes: f.reminder ? Number(f.reminder) : null,
    attendeeIds: f.attendeeIds,
  }
  try {
    emit('saved', m ? await wh(`/api/meetings/${m.id}`, { method: 'PUT', body }) : await wh(`/api/projects/${whId.value}/meetings`, { method: 'POST', body }))
  } catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<template>
  <form class="wk-card wk-stack" @submit.prevent="submit">
    <h2>{{ meeting ? 'Sửa cuộc họp' : 'Lên lịch cuộc họp' }}</h2>
    <div v-if="!meeting" class="wk-template-grid" role="group" aria-label="Chọn mẫu cuộc họp">
      <button v-for="t in templates ?? []" :key="t.type" type="button" class="wk-template-card" :class="{ on: f.type === t.type }" @click="applyTemplate(t.type)">
        <strong>{{ t.name }}</strong>
        <span>{{ t.description }}</span>
        <span>{{ t.durationMinutes }} phút</span>
      </button>
    </div>
    <label v-else class="wk-field">
      <span>Loại</span>
      <select v-model="f.type"><option v-for="t in MEETING_TYPES" :key="t" :value="t">{{ MEETING_TYPE_LABELS[t] }}</option></select>
    </label>
    <label class="wk-field"><span>Tiêu đề</span><input v-model="f.title" type="text" required maxlength="200" /></label>
    <div class="wk-row">
      <label class="wk-field"><span>Bắt đầu</span><input :value="f.start" type="datetime-local" required @input="changeStart($event.target.value)" /></label>
      <label class="wk-field"><span>Kết thúc</span><input v-model="f.end" type="datetime-local" required :min="f.start" /></label>
      <label class="wk-field">
        <span>Nhắc trước giờ họp</span>
        <select v-model="f.reminder"><option v-for="o in REMINDER_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option></select>
      </label>
    </div>
    <div class="wk-row">
      <label class="wk-field"><span>Địa điểm</span><input v-model="f.location" type="text" maxlength="255" /></label>
      <label class="wk-field"><span>Liên kết họp trực tuyến</span><input v-model="f.onlineLink" type="text" inputmode="url" maxlength="500" placeholder="https://…" /></label>
    </div>
    <div class="wk-row">
      <label class="wk-field">
        <span>Người tổ chức</span>
        <select v-model="f.organizerId">
          <option value="">{{ meeting ? 'Giữ nguyên' : 'Tôi' }}</option>
          <option v-for="p in members ?? []" :key="p.userId" :value="p.userId">{{ p.fullName }}</option>
        </select>
      </label>
      <label class="wk-field">
        <span>Sprint liên quan</span>
        <select v-model="f.sprintId">
          <option value="">Không</option>
          <option v-for="s in sprints ?? []" :key="s.id" :value="s.id">{{ s.name }}</option>
        </select>
      </label>
    </div>
    <fieldset class="wk-stack" style="border: none; padding: 0; margin: 0">
      <legend class="wk-muted wk-small">Người tham dự</legend>
      <div class="wk-row">
        <label v-for="p in (members ?? []).filter((x) => x.userId !== organizer)" :key="p.userId" class="wk-check" style="color: var(--text)">
          <input type="checkbox" :checked="f.attendeeIds.includes(p.userId)" @change="toggleAttendee(p.userId, $event.target.checked)" /> {{ p.fullName }}
        </label>
        <span v-if="!(members ?? []).some((x) => x.userId !== organizer)" class="wk-muted wk-small">Dự án chưa có thành viên khác.</span>
      </div>
    </fieldset>
    <label class="wk-field"><span>Agenda</span><textarea v-model="f.agenda" rows="6" maxlength="20000" /></label>
    <label class="wk-field"><span>Mô tả (không bắt buộc)</span><textarea v-model="f.description" rows="3" maxlength="5000" style="min-height: 60px" /></label>
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <div class="wk-row">
      <button type="submit" class="wk-btn" :disabled="busy || !f.title.trim()">{{ meeting ? 'Lưu thay đổi' : 'Lên lịch' }}</button>
      <button type="button" class="wk-btn wk-btn-secondary" @click="emit('cancel')">Hủy</button>
    </div>
  </form>
</template>
