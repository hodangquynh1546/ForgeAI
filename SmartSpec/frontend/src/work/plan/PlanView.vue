<script setup>
import { useWork } from '../context'
import BreakdownPlanner from './BreakdownPlanner.vue'
import SprintPlanner from './SprintPlanner.vue'

/** Tab "AI lập kế hoạch": từ use case đã duyệt ra task, rồi từ backlog ra sprint (Cổng 3). */
const { project, active } = useWork()
</script>

<template>
  <div class="wk-stack">
    <p v-if="!active" class="wk-card wk-muted">Dự án đang lưu trữ: không lập kế hoạch được.</p>
    <template v-else>
      <BreakdownPlanner />
      <SprintPlanner v-if="project.methodology === 'SCRUM'" />
      <p v-else class="wk-card wk-small wk-muted">Dự án theo Kanban không có sprint: sau khi tạo task, kéo việc trên Board.</p>
    </template>
  </div>
</template>
