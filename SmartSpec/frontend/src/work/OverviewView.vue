<script setup>
import { computed, watch } from 'vue'
import { useResource } from './useResource'
import { useWork } from './context'
import { formatDay, localIsoDate, METHODOLOGY_LABELS, PROJECT_ROLE_LABELS, PROJECT_ROLES, PROJECT_STATUS_LABELS, scheduleProgress } from './labels'

const { whId, project, members, tick, issueLink } = useWork()
const at = (suffix) => computed(() => (whId.value ? `/api/projects/${whId.value}${suffix}` : null))

// Quá hạn tính theo ngày: để trình duyệt nói hôm nay là ngày nào.
const today = localIsoDate()
const { data: stats, reload: reloadStats } = useResource(at(`/stats?today=${today}`))
const { data: sprints, reload: reloadSprint } = useResource(at('/sprints?status=ACTIVE'))
const { data: alerts, error: alertsError, reload: reloadAlerts } = useResource(at('/alerts'))
// Task có use case đã đổi ở phiên bản đặc tả mới, đang chờ người làm quyết định giữ hay làm lại.
const { data: reqChanges, reload: reloadReq } = useResource(at('/requirement-changes'))
watch(tick, () => {
  reloadStats()
  reloadSprint()
  reloadAlerts()
  reloadReq()
})

const sprint = computed(() => sprints.value?.[0] ?? null)
const progress = computed(() => scheduleProgress(project.value.startDate, project.value.endDate))
const LEADERSHIP = ['PROJECT_MANAGER', 'PRODUCT_OWNER', 'SCRUM_MASTER']
const holders = (role) => (members.value ?? []).filter((m) => m.roles.includes(role))

const SEVERITY = {
  CRITICAL: { label: 'Nghiêm trọng', cls: 'wk-blocked' },
  WARNING: { label: 'Cần chú ý', cls: '' },
  INFO: { label: 'Lưu ý', cls: '' },
}
// Liên kết trong cảnh báo là đường dẫn của WorkHub; chỉ chuyển được loại /issues/<id> sang trang trong ứng dụng.
const alertLink = (link) => {
  const m = /^\/issues\/([^/?#]+)/.exec(link || '')
  return m ? issueLink(m[1]) : null
}
</script>

<template>
  <div class="wk-two">
    <div class="wk-col">
      <section class="wk-card wk-stack">
        <h2>Thông tin dự án</h2>
        <p v-if="project.description" class="wk-prewrap">{{ project.description }}</p>
        <dl class="wk-facts">
          <dt>Mã dự án</dt><dd>{{ project.key }}</dd>
          <dt>Trạng thái</dt><dd>{{ PROJECT_STATUS_LABELS[project.status] }}</dd>
          <dt>Phương pháp</dt><dd>{{ METHODOLOGY_LABELS[project.methodology] }}</dd>
          <dt>Team</dt><dd>{{ project.teamName }}</dd>
          <dt>Bắt đầu</dt><dd>{{ formatDay(project.startDate) }}</dd>
          <dt>Kết thúc dự kiến</dt><dd>{{ formatDay(project.endDate) }}</dd>
        </dl>
      </section>

      <section v-if="project.methodology === 'SCRUM'" class="wk-card wk-stack">
        <h2>Sprint hiện tại</h2>
        <template v-if="sprint">
          <p class="wk-prewrap"><strong>{{ sprint.name }}</strong> <span class="wk-muted wk-small">{{ formatDay(sprint.startDate) }} → {{ formatDay(sprint.endDate) }}</span></p>
          <p v-if="sprint.goal" class="wk-prewrap">Mục tiêu: {{ sprint.goal }}</p>
          <p class="wk-muted wk-prewrap">{{ sprint.doneIssueCount }}/{{ sprint.issueCount }} công việc · {{ sprint.donePoints }}/{{ sprint.scopePoints }} SP đã xong</p>
        </template>
        <p v-else class="wk-muted wk-prewrap">Chưa có sprint nào đang chạy.</p>
      </section>

      <section v-if="reqChanges?.length" class="wk-card wk-stack">
        <h2>Yêu cầu đã thay đổi</h2>
        <p class="wk-muted wk-small wk-prewrap">Use case của các task này đã đổi trong phiên bản đặc tả mới. Mở task để xem phần khác biệt và chọn giữ hay làm lại.</p>
        <ul class="wk-list">
          <li v-for="i in reqChanges" :key="i.id" class="wk-issue">
            <div class="wk-issue-main">
              <span class="wk-row"><span class="wk-key">{{ i.key }}</span><router-link :to="issueLink(i.id)">{{ i.title }}</router-link></span>
              <span class="wk-muted wk-small">
                {{ i.spec.change.removed ? `Use case bị bỏ ở phiên bản ${i.spec.change.toVersion}` : `Phiên bản ${i.spec.change.fromVersion ?? '(chưa ghi)'} → ${i.spec.change.toVersion}` }}
                · {{ i.assignee?.fullName ?? 'Chưa giao' }}
              </span>
            </div>
            <span class="wk-chip wk-req-changed">Chờ quyết định</span>
          </li>
        </ul>
      </section>

      <section class="wk-card wk-stack">
        <h2>Cảnh báo tiến độ</h2>
        <p v-if="alertsError" class="wk-error-line">{{ alertsError }}</p>
        <p v-if="alerts?.length === 0" class="wk-muted wk-prewrap">Chưa có rủi ro nào theo các ngưỡng đã đặt. Việc quá hạn, bị chặn, quá tải hay sprint có nguy cơ sẽ hiện ở đây.</p>
        <ul class="wk-list">
          <li v-for="(a, i) in alerts ?? []" :key="`${a.kind}-${a.subjectId}-${i}`" class="wk-issue">
            <div class="wk-issue-main">
              <router-link v-if="alertLink(a.link)" :to="alertLink(a.link)">{{ a.title }}</router-link>
              <strong v-else>{{ a.title }}</strong>
              <span v-if="a.detail" class="wk-muted wk-small">{{ a.detail }}</span>
            </div>
            <span class="wk-badge" :class="SEVERITY[a.severity]?.cls">{{ SEVERITY[a.severity]?.label ?? a.severity }}</span>
          </li>
        </ul>
      </section>

      <section class="wk-card wk-stack">
        <h2>Công việc</h2>
        <template v-if="stats">
          <div class="wk-stats">
            <div class="wk-stat"><strong>{{ stats.total }}</strong><span class="wk-muted wk-small">Tổng số</span></div>
            <div class="wk-stat"><strong>{{ stats.toDo }}</strong><span class="wk-muted wk-small">Chưa bắt đầu</span></div>
            <div class="wk-stat"><strong>{{ stats.inProgress }}</strong><span class="wk-muted wk-small">Đang thực hiện</span></div>
            <div class="wk-stat"><strong>{{ stats.done }}</strong><span class="wk-muted wk-small">Hoàn thành</span></div>
            <div class="wk-stat" :class="{ 'wk-stat-warn': stats.overdue > 0 }"><strong>{{ stats.overdue }}</strong><span class="wk-muted wk-small">Quá hạn</span></div>
            <div class="wk-stat"><strong>{{ stats.donePoints }}/{{ stats.totalPoints }}</strong><span class="wk-muted wk-small">Story Points xong</span></div>
          </div>
          <p class="wk-muted wk-small wk-prewrap">Không tính Epic. Quá hạn = có hạn đã qua mà chưa hoàn thành.</p>
        </template>
      </section>

      <section class="wk-card wk-stack">
        <h2>Tiến độ thời gian</h2>
        <template v-if="progress">
          <div class="wk-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="progress.percent">
            <div :style="{ width: `${progress.percent}%` }" />
          </div>
          <p class="wk-muted wk-prewrap">
            <template v-if="progress.notStarted">Chưa bắt đầu ({{ progress.totalDays }} ngày kế hoạch).</template>
            <template v-else-if="progress.finished">Đã qua ngày kết thúc dự kiến ({{ progress.totalDays }} ngày kế hoạch).</template>
            <template v-else>Ngày {{ progress.elapsedDays }}/{{ progress.totalDays }} · còn {{ progress.remainingDays }} ngày ({{ progress.percent }}%).</template>
          </p>
        </template>
        <p v-else class="wk-muted wk-prewrap">Chưa đặt ngày bắt đầu và kết thúc cho dự án.</p>
      </section>
    </div>

    <div class="wk-col">
      <section class="wk-card wk-stack">
        <h2>Đội ngũ chính</h2>
        <div v-for="role in LEADERSHIP" :key="role" class="wk-between">
          <span class="wk-muted wk-small">{{ PROJECT_ROLE_LABELS[role] }}</span>
          <strong>{{ holders(role).length ? holders(role).map((h) => h.fullName).join(', ') : 'Chưa có' }}</strong>
        </div>
      </section>
      <section class="wk-card wk-stack">
        <h2>Thành viên theo vai trò</h2>
        <div v-for="role in PROJECT_ROLES" :key="role" class="wk-between">
          <span>{{ PROJECT_ROLE_LABELS[role] }}</span>
          <strong>{{ holders(role).length }}</strong>
        </div>
      </section>
    </div>
  </div>
</template>
