<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { formatDayLong, formatTime, MEETING_TYPE_LABELS, MEETING_TYPES, RESPONSE_LABELS } from './labels'
import MeetingForm from './MeetingForm.vue'

const router = useRouter()
const { ssId, whId, can, tick, me } = useWork()
const canManage = computed(() => can('MANAGE_MEETINGS'))
const when = ref('upcoming')
const type = ref('')
const mine = ref(false)
const creating = ref(false)
// Ranh giới "sắp tới / đã qua" cố định lúc mở trang để danh sách không tải lại liên tục.
const now = new Date().toISOString()

const path = computed(() => {
  if (!whId.value) return null
  const q = new URLSearchParams()
  if (when.value === 'upcoming') q.set('from', now)
  else {
    q.set('to', now)
    q.set('newestFirst', 'true')
  }
  if (type.value) q.set('type', type.value)
  if (mine.value && me.value) q.set('personId', me.value.id)
  return `/api/projects/${whId.value}/meetings?${q}`
})
const { data, error, reload } = useResource(path)
watch(tick, reload)

// Nhóm theo ngày (múi giờ trình duyệt), giữ thứ tự của máy chủ.
const groups = computed(() => {
  const out = []
  for (const m of data.value ?? []) {
    const day = new Date(m.startsAt).toDateString()
    const last = out.at(-1)
    if (last?.day === day) last.items.push(m)
    else out.push({ day, items: [m] })
  }
  return out
})
const link = (m) => `/project/${ssId.value}/work/meetings/${m.id}`
</script>

<template>
  <div class="wk-stack">
    <div class="wk-filters wk-sticky-bar">
      <span class="wk-segmented" role="group" aria-label="Thời gian">
        <button type="button" :class="{ on: when === 'upcoming' }" @click="when = 'upcoming'">Sắp tới</button>
        <button type="button" :class="{ on: when === 'past' }" @click="when = 'past'">Đã qua</button>
      </span>
      <select v-model="type" aria-label="Loại cuộc họp">
        <option value="">Mọi loại</option>
        <option v-for="t in MEETING_TYPES" :key="t" :value="t">{{ MEETING_TYPE_LABELS[t] }}</option>
      </select>
      <label class="wk-check"><input v-model="mine" type="checkbox" /> Của tôi</label>
      <router-link :to="`/project/${ssId}/work/calendar`" class="wk-btn wk-btn-secondary wk-btn-small">Xem lịch</router-link>
      <button v-if="canManage" type="button" class="wk-btn wk-btn-small" @click="creating = !creating">Lên lịch họp</button>
    </div>
    <MeetingForm v-if="creating" @saved="(m) => router.push(link(m))" @cancel="creating = false" />
    <p v-if="error" class="wk-error-line">{{ error }}</p>
    <p v-if="!data && !error" class="wk-muted">Đang tải…</p>
    <section v-if="data && data.length === 0" class="wk-card wk-stack">
      <h2>{{ when === 'upcoming' ? 'Chưa có cuộc họp nào sắp tới' : 'Chưa có cuộc họp nào đã qua' }}</h2>
      <p class="wk-muted wk-prewrap">
        {{ canManage && when === 'upcoming' ? 'Lên lịch Sprint Planning, Daily Scrum hay Retrospective từ các mẫu có sẵn.' : 'Khi có cuộc họp phù hợp bộ lọc, nó sẽ xuất hiện ở đây.' }}
      </p>
    </section>
    <section v-for="g in groups" :key="g.day" class="wk-stack">
      <h3 style="text-transform: capitalize">{{ formatDayLong(g.items[0].startsAt) }}</h3>
      <router-link v-for="m in g.items" :key="m.id" :to="link(m)" class="wk-card wk-meeting" :class="{ 'wk-cancelled': m.status === 'CANCELLED' }" style="text-decoration: none">
        <div class="wk-meeting-time"><strong>{{ formatTime(m.startsAt) }}</strong><span class="wk-muted wk-small">{{ formatTime(m.endsAt) }}</span></div>
        <div class="wk-stack" style="gap: 3px; flex: 1; min-width: 0">
          <div class="wk-row">
            <strong>{{ m.title }}</strong>
            <span class="wk-badge">{{ MEETING_TYPE_LABELS[m.type] }}</span>
            <span v-if="m.status === 'CANCELLED'" class="wk-badge">Đã hủy</span>
            <span v-if="m.sprint" class="wk-chip">{{ m.sprint.name }}</span>
          </div>
          <span class="wk-muted wk-small">
            {{ m.organizer?.fullName ?? 'Ai đó' }} tổ chức · {{ m.attendeeCount + 1 }} người<template v-if="m.location"> · {{ m.location }}</template><template v-if="m.onlineLink"> · trực tuyến</template><template v-if="m.openActionItems > 0"> · {{ m.openActionItems }} việc cần làm</template>
          </span>
        </div>
        <span v-if="m.myResponse" class="wk-badge">{{ RESPONSE_LABELS[m.myResponse] }}</span>
      </router-link>
    </section>
  </div>
</template>
