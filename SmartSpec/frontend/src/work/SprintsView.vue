<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDay, SPRINT_STATUS_LABELS } from './labels'
import SprintForm from './SprintForm.vue'

const router = useRouter()
const { ssId, whId, project, can, tick } = useWork()
const { data: sprints, error, reload } = useResource(computed(() => (whId.value ? `/api/projects/${whId.value}/sprints` : null)))
watch(tick, reload)
const creating = ref(false)

const group = (statuses) => (sprints.value ?? []).filter((s) => statuses.includes(s.status))
const sections = computed(() => [
  ['Đang chạy', group(['ACTIVE'])],
  ['Sắp tới', group(['FUTURE']).reverse()],
  ['Đã đóng', group(['COMPLETED', 'CANCELLED'])],
])
const link = (s) => `/project/${ssId.value}/work/sprints/${s.id}`

function created(sprint) {
  creating.value = false
  reload()
  router.push(link(sprint))
}
</script>

<template>
  <section v-if="project.methodology !== 'SCRUM'" class="wk-card wk-stack">
    <h2>Sprint</h2>
    <p class="wk-muted wk-prewrap">Dự án này dùng Kanban nên không có Sprint. Hãy xem Board để theo dõi công việc.</p>
  </section>

  <div v-else class="wk-stack">
    <section class="wk-card wk-stack">
      <div class="wk-between">
        <h2>Sprint</h2>
        <button v-if="can('MANAGE_SPRINTS')" type="button" class="wk-btn wk-btn-secondary wk-btn-small" @click="creating = !creating">
          {{ creating ? 'Đóng' : 'Tạo Sprint' }}
        </button>
      </div>
      <SprintForm v-if="creating" :suggested-name="`Sprint ${(sprints?.length ?? 0) + 1}`" @saved="created" />
      <p v-if="error" class="wk-error-line">{{ error }}</p>
      <p v-if="sprints?.length === 0 && !creating" class="wk-muted wk-prewrap">Chưa có Sprint nào. Hãy tạo Sprint đầu tiên rồi đưa công việc từ Backlog vào.</p>
    </section>

    <template v-for="[title, list] in sections" :key="title">
      <section v-if="list.length" class="wk-card wk-stack">
        <h2>{{ title }}</h2>
        <router-link v-for="s in list" :key="s.id" :to="link(s)" class="wk-link-row">
          <div class="wk-stack" style="gap: 2px">
            <strong>{{ s.name }}</strong>
            <span class="wk-muted wk-small">
              {{ formatDay(s.startDate) }} → {{ formatDay(s.endDate) }} · {{ s.issueCount }} công việc · {{ s.donePoints }}/{{ s.scopePoints }} SP<template v-if="s.facilitator"> · điều phối: {{ s.facilitator.fullName }}</template>
            </span>
            <span v-if="s.goal" class="wk-small">Mục tiêu: {{ s.goal }}</span>
          </div>
          <span class="wk-badge" :class="`wk-status-${s.status.toLowerCase()}`">{{ SPRINT_STATUS_LABELS[s.status] }}</span>
        </router-link>
      </section>
    </template>
  </div>
</template>
