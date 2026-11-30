<script setup>
import { computed } from 'vue'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDay, GOAL_OUTCOME_LABELS } from './labels'

const props = defineProps({ sprintId: { type: String, required: true } })
const { issueLink } = useWork()
const { data: report, error } = useResource(computed(() => `/api/sprints/${props.sprintId}/report`))
const lists = computed(() =>
  report.value
    ? [
        ['Đã hoàn thành', report.value.doneIssues, 'Không có công việc nào hoàn thành.'],
        ['Chưa hoàn thành (đã chuyển đi)', report.value.unfinishedIssues, 'Mọi công việc đã hoàn thành.'],
        ...(report.value.removedIssues.length ? [['Đã bỏ khỏi Sprint', report.value.removedIssues, '']] : []),
      ]
    : [],
)
</script>

<template>
  <p v-if="error" class="wk-error-line">{{ error }}</p>
  <div v-else-if="report" class="wk-stack">
    <section class="wk-card wk-stack">
      <h2>Báo cáo Sprint</h2>
      <dl class="wk-facts">
        <dt>Mục tiêu</dt><dd>{{ report.sprint.goalOutcome ? GOAL_OUTCOME_LABELS[report.sprint.goalOutcome] : '—' }}</dd>
        <template v-if="report.sprint.goalNote"><dt>Ghi chú</dt><dd class="wk-prewrap">{{ report.sprint.goalNote }}</dd></template>
        <dt>Cam kết</dt><dd>{{ report.sprint.committedIssues ?? 0 }} việc · {{ report.sprint.committedPoints ?? 0 }} SP</dd>
        <dt>Hoàn thành</dt><dd>{{ report.sprint.completedIssues ?? 0 }} việc · {{ report.sprint.completedPoints ?? 0 }} SP</dd>
        <dt>Thay đổi phạm vi</dt>
        <dd>+{{ report.dashboard.addedIssues }} việc (+{{ report.dashboard.addedPoints }} SP) / −{{ report.dashboard.removedIssues }} việc (−{{ report.dashboard.removedPoints }} SP)</dd>
      </dl>
    </section>
    <section v-for="[title, issues, empty] in lists" :key="title" class="wk-card wk-stack">
      <h2>{{ title }} ({{ issues.length }})</h2>
      <p v-if="!issues.length" class="wk-muted">{{ empty }}</p>
      <ul class="wk-list">
        <li v-for="i in issues" :key="i.id" class="wk-issue">
          <div class="wk-issue-title" style="flex: 1"><span class="wk-key">{{ i.key }}</span> <router-link :to="issueLink(i.id)">{{ i.title }}</router-link></div>
          <span class="wk-points">{{ i.storyPoints ?? '–' }}</span>
        </li>
      </ul>
    </section>
    <section v-if="report.snapshots.length" class="wk-card wk-stack">
      <h2>Số liệu theo ngày</h2>
      <table class="wk-table">
        <thead><tr><th>Ngày</th><th>Phạm vi (SP)</th><th>Xong (SP)</th><th>Còn lại (SP)</th><th>Việc xong</th></tr></thead>
        <tbody>
          <tr v-for="s in report.snapshots" :key="s.date">
            <td>{{ formatDay(s.date) }}</td><td>{{ s.scopePoints }}</td><td>{{ s.donePoints }}</td><td>{{ s.scopePoints - s.donePoints }}</td><td>{{ s.doneIssues }}/{{ s.scopeIssues }}</td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>
