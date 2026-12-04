<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useResource } from '../useResource'
import { useWork } from '../context'
import { formatDayLong, formatTime, MEETING_TYPE_LABELS } from './labels'

const { ssId, whId, members, tick, issueLink } = useWork()
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const LAYERS = [
  { id: 'MEETING', label: 'Cuộc họp' },
  { id: 'SPRINT', label: 'Sprint' },
  { id: 'DUE_DATE', label: 'Hạn công việc' },
]

const today = new Date()
const todayIso = iso(today)
const month = ref(new Date(today.getFullYear(), today.getMonth(), 1))
const selected = ref(todayIso)
const personId = ref('')
const layers = reactive({ MEETING: true, SPRINT: true, DUE_DATE: true })

/** Lưới 6x7 ngày (thứ Hai đầu tuần) chứa `month`. */
const days = computed(() => {
  const first = month.value
  const offset = (first.getDay() + 6) % 7
  const start = addDays(first, -offset)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
})
// Lấy rộng thêm một ngày mỗi bên: máy chủ cắt ngày theo múi giờ của nó, trình duyệt theo múi giờ người xem.
const path = computed(() =>
  whId.value
    ? `/api/projects/${whId.value}/calendar?from=${iso(addDays(days.value[0], -1))}&to=${iso(addDays(days.value[41], 1))}${personId.value ? `&personId=${personId.value}` : ''}`
    : null,
)
const { data, error, reload } = useResource(path)
watch(tick, reload)

const order = (e) => (e.kind === 'SPRINT' ? 0 : e.kind === 'MEETING' ? 1 : 2)
const byDay = computed(() => {
  const map = new Map()
  const push = (key, e) => map.set(key, [...(map.get(key) ?? []), e])
  for (const e of data.value?.events ?? []) {
    if (!layers[e.kind]) continue
    if (e.kind === 'MEETING' && e.startsAt) push(iso(new Date(e.startsAt)), e)
    else if (e.kind === 'DUE_DATE' && e.startDate) push(e.startDate, e)
    else if (e.kind === 'SPRINT' && e.startDate && e.endDate) {
      for (let d = new Date(`${e.startDate}T00:00:00`); iso(d) <= e.endDate; d = addDays(d, 1)) push(iso(d), e)
    }
  }
  for (const list of map.values()) list.sort((a, b) => order(a) - order(b) || (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))
  return map
})
const eventsOf = (day) => byDay.value.get(iso(day)) ?? []
const selectedEvents = computed(() => byDay.value.get(selected.value) ?? [])
const title = computed(() => month.value.toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' }))

const shift = (n) => (month.value = new Date(month.value.getFullYear(), month.value.getMonth() + n, 1))
function goToday() {
  month.value = new Date(today.getFullYear(), today.getMonth(), 1)
  selected.value = todayIso
}
function eventLink(e) {
  if (e.kind === 'MEETING') return `/project/${ssId.value}/work/meetings/${e.id}`
  if (e.kind === 'SPRINT') return `/project/${ssId.value}/work/sprints/${e.id}`
  return issueLink(e.id)
}
function describe(e) {
  if (e.kind === 'MEETING' && e.startsAt && e.endsAt) {
    return `${formatTime(e.startsAt)} – ${formatTime(e.endsAt)} · ${MEETING_TYPE_LABELS[e.detail ?? 'GENERAL']}${e.status === 'CANCELLED' ? ' · đã hủy' : ''}`
  }
  if (e.kind === 'SPRINT') return `Sprint ${e.startDate?.split('-').reverse().join('/')} → ${e.endDate?.split('-').reverse().join('/')}`
  return e.status === 'DONE' ? 'Hạn công việc · đã hoàn thành' : 'Hạn công việc'
}
</script>

<template>
  <div class="wk-stack">
    <div class="wk-filters wk-sticky-bar">
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" aria-label="Tháng trước" @click="shift(-1)">‹</button>
      <h2 style="text-transform: capitalize; min-width: 140px; text-align: center">{{ title }}</h2>
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" aria-label="Tháng sau" @click="shift(1)">›</button>
      <button type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="goToday">Hôm nay</button>
      <select v-model="personId" aria-label="Lọc theo thành viên">
        <option value="">Cả dự án</option>
        <option v-for="m in members ?? []" :key="m.userId" :value="m.userId">{{ m.fullName }}</option>
      </select>
      <label v-for="l in LAYERS" :key="l.id" class="wk-check"><input v-model="layers[l.id]" type="checkbox" /> {{ l.label }}</label>
      <router-link :to="`/project/${ssId}/work/meetings`" class="wk-btn wk-btn-secondary wk-btn-small">Danh sách cuộc họp</router-link>
    </div>
    <p v-if="error" class="wk-error-line">{{ error }}</p>

    <div class="wk-calendar" role="grid" :aria-label="title">
      <div v-for="d in WEEKDAYS" :key="d" class="wk-cal-weekday" role="columnheader">{{ d }}</div>
      <button
        v-for="day in days"
        :key="iso(day)"
        type="button"
        role="gridcell"
        class="wk-cal-day"
        :class="{ other: day.getMonth() !== month.getMonth(), selected: iso(day) === selected, today: iso(day) === todayIso }"
        :aria-label="`${day.toLocaleDateString('vi-VN', { dateStyle: 'full' })}, ${eventsOf(day).length} sự kiện`"
        @click="selected = iso(day)"
      >
        <span class="wk-cal-date">{{ day.getDate() }}</span>
        <span v-for="s in eventsOf(day).filter((e) => e.kind === 'SPRINT')" :key="s.id" class="wk-cal-sprint">
          {{ iso(day) === s.startDate || day.getDay() === 1 ? s.title : '\u00a0' }}
        </span>
        <span
          v-for="e in eventsOf(day).filter((x) => x.kind !== 'SPRINT').slice(0, 3)"
          :key="`${e.kind}-${e.id}`"
          class="wk-cal-event"
          :class="[`wk-cal-${e.kind.toLowerCase()}`, { dim: e.status === 'CANCELLED' || e.status === 'DONE' }]"
        >
          {{ e.kind === 'MEETING' && e.startsAt ? `${formatTime(e.startsAt)} ` : '' }}{{ e.title }}
        </span>
        <span v-if="eventsOf(day).filter((x) => x.kind !== 'SPRINT').length > 3" class="wk-cal-more">+{{ eventsOf(day).filter((x) => x.kind !== 'SPRINT').length - 3 }} nữa</span>
      </button>
    </div>

    <section class="wk-card wk-stack">
      <h2 style="text-transform: capitalize">{{ formatDayLong(`${selected}T12:00:00`) }}</h2>
      <p v-if="!selectedEvents.length" class="wk-muted">Không có sự kiện nào trong ngày này.</p>
      <div v-for="e in selectedEvents" :key="`${e.kind}-${e.id}`" class="wk-stack" style="gap: 1px">
        <router-link :to="eventLink(e)">{{ e.title }}</router-link>
        <span class="wk-muted wk-small">{{ describe(e) }}</span>
      </div>
    </section>
  </div>
</template>
