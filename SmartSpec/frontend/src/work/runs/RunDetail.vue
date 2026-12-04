<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'
import { formatDateTime } from '../labels'
import { CI_CONCLUSION, CI_STATUS, EVENT_LABELS, isActive, RUN_STATUS, REVIEW_STATE, duration, runError, usd } from './labels'

/**
 * Một lượt chạy AI cho một task: trạng thái, PR, CI, kết quả test, file đã đổi, chi phí và dòng thời gian; thao tác
 * theo trạng thái: trả lời câu hỏi (NEEDS_INFO), huỷ (đang chạy), chạy lại (ERROR), yêu cầu sửa tiếp (PR đang mở).
 * AI không bao giờ merge hay đặt task Hoàn thành: người review merge trên GitHub.
 */
const props = defineProps({
  run: { type: Object, required: true },
  showTask: { type: Boolean, default: false },
  taskLink: { type: String, default: null },
})
const emit = defineEmits(['changed'])

const st = computed(() => RUN_STATUS[props.run.status] ?? { label: props.run.status, hint: '' })
const tests = computed(() => props.run.result?.tests ?? null)
const events = computed(() => [...(props.run.events ?? [])].reverse())
const showAllEvents = ref(false)

const busy = ref(false)
const error = ref(null)
const answerText = ref('')
const followText = ref('')
const following = ref(false)
async function act(path, body) {
  busy.value = true
  error.value = null
  try {
    await axiosClient.post(`/api/ai-runs/${props.run.id}/${path}`, body ?? {})
    answerText.value = ''
    followText.value = ''
    following.value = false
    emit('changed')
  } catch (e) {
    error.value = runError(e, 'Không thực hiện được')
  } finally {
    busy.value = false
  }
}
const cancel = async () => await appConfirm('Huỷ lượt chạy này? Nhánh đã đẩy (nếu có) vẫn giữ trên GitHub.') && act('cancel')
</script>

<template>
  <article class="run" :class="`run-${run.status.toLowerCase()}`">
    <header class="run-head">
      <span class="run-badge" :title="st.hint">{{ st.label }}</span>
      <span v-if="showTask" class="run-task">
        <router-link v-if="taskLink" :to="taskLink"><span class="wk-key">{{ run.task?.key }}</span> {{ run.task?.title }}</router-link>
        <template v-else><span class="wk-key">{{ run.task?.key }}</span> {{ run.task?.title }}</template>
      </span>
      <span class="wk-small wk-muted">Lượt {{ run.attempt }}<template v-if="run.parentRunId"> · sửa tiếp theo review</template> · {{ formatDateTime(run.createdAt) }}</span>
    </header>
    <p v-if="st.hint && isActive(run.status)" class="wk-small wk-muted">{{ st.hint }}.</p>

    <dl class="wk-facts run-facts">
      <dt>Kho / nhánh</dt>
      <dd class="run-mono">{{ run.repo?.full_name }} · {{ run.branch }}</dd>
      <template v-if="run.pr?.url">
        <dt>Pull request</dt>
        <dd>
          <a :href="run.pr.url" target="_blank" rel="noopener">#{{ run.pr.number }}</a>
          <span v-if="run.pr.review_state" class="wk-chip">{{ REVIEW_STATE[run.pr.review_state] ?? run.pr.review_state }}</span>
        </dd>
      </template>
      <template v-if="run.ci?.status">
        <dt>CI</dt>
        <dd>
          <span class="wk-chip" :class="{ 'wk-blocked': run.ci.conclusion === 'failure' }">
            {{ run.ci.conclusion ? CI_CONCLUSION[run.ci.conclusion] ?? run.ci.conclusion : CI_STATUS[run.ci.status] ?? run.ci.status }}
          </span>
          <a v-if="run.ci.url" :href="run.ci.url" target="_blank" rel="noopener" class="wk-small">Xem trên GitHub</a>
        </dd>
      </template>
      <template v-if="tests">
        <dt>Test trên máy</dt>
        <dd>
          <template v-if="tests.passed == null && tests.failed == null">{{ tests.ok ? 'Đạt' : tests.timedOut ? 'Quá giờ' : 'Hỏng' }}</template>
          <template v-else><strong>{{ tests.passed ?? 0 }}</strong> đạt · <strong :class="{ bad: tests.failed }">{{ tests.failed ?? 0 }}</strong> hỏng</template>
          <template v-if="tests.skipped"> · {{ tests.skipped }} bỏ qua</template>
          <span v-if="tests.command" class="wk-small wk-muted run-mono"> ({{ tests.command }})</span>
        </dd>
      </template>
      <dt>Thời gian</dt>
      <dd>{{ duration(run.startedAt ?? run.createdAt, run.finishedAt) }}</dd>
      <dt>Chi phí AI</dt>
      <dd>{{ usd(run.result?.cost_usd) }}<template v-if="run.result?.tokens"> · {{ run.result.tokens.toLocaleString('vi-VN') }} token</template><template v-if="run.budgetUsd"> / ngân sách {{ usd(run.budgetUsd) }}</template></dd>
    </dl>

    <p v-if="run.error" class="wk-error-line">{{ run.error }}</p>
    <div v-if="run.result?.summary" class="run-summary">
      <strong class="wk-small">Tóm tắt của AI</strong>
      <p class="wk-prewrap">{{ run.result.summary }}</p>
    </div>
    <details v-if="run.result?.files_changed?.length" class="wk-small">
      <summary>{{ run.result.files_changed.length }} file đã đổi</summary>
      <ul class="run-mono run-files"><li v-for="f in run.result.files_changed" :key="f">{{ f }}</li></ul>
    </details>
    <details v-if="tests?.output" class="wk-small">
      <summary>Kết quả chạy test</summary>
      <pre class="run-out">{{ tests.output }}</pre>
    </details>

    <form v-if="run.status === 'NEEDS_INFO'" class="run-ask" @submit.prevent="act('answer', { answer: answerText })">
      <strong class="wk-small">AI hỏi:</strong>
      <p class="wk-prewrap">{{ run.question }}</p>
      <textarea v-model="answerText" rows="3" aria-label="Câu trả lời cho AI" placeholder="Trả lời để AI làm tiếp" />
      <div class="wk-row"><button type="submit" class="wk-btn" :disabled="busy || !answerText.trim()">Gửi câu trả lời</button></div>
    </form>

    <form v-if="following" class="run-ask" @submit.prevent="act('follow-up', { instructions: followText })">
      <textarea v-model="followText" rows="3" aria-label="Yêu cầu sửa tiếp" placeholder="Cần sửa gì thêm trên PR này?" />
      <div class="wk-row">
        <button type="submit" class="wk-btn" :disabled="busy || !followText.trim()">Giao AI sửa tiếp</button>
        <button type="button" class="wk-btn wk-btn-secondary" @click="following = false">Huỷ</button>
      </div>
    </form>

    <div class="wk-row">
      <button v-if="isActive(run.status)" type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="busy" @click="cancel">Huỷ lượt chạy</button>
      <button v-if="run.status === 'ERROR'" type="button" class="wk-btn wk-btn-small" :disabled="busy" @click="act('retry')">Chạy lại</button>
      <button v-if="run.status === 'PR_OPEN' && !following" type="button" class="wk-btn wk-btn-secondary wk-btn-small" :disabled="busy" @click="following = true">Yêu cầu AI sửa tiếp</button>
    </div>
    <p v-if="error" class="wk-error-line">{{ error }}</p>

    <details v-if="events.length" class="run-events" :open="isActive(run.status)">
      <summary class="wk-small">Dòng thời gian ({{ events.length }})</summary>
      <ol>
        <li v-for="(e, i) in showAllEvents ? events : events.slice(0, 15)" :key="i">
          <span class="wk-small wk-muted">{{ formatDateTime(e.at) }}</span>
          <span class="wk-chip">{{ EVENT_LABELS[e.type] ?? e.type }}</span>
          <span class="wk-small wk-prewrap">{{ e.type === 'status' ? RUN_STATUS[e.message]?.label ?? e.message : e.message }}</span>
        </li>
      </ol>
      <button v-if="events.length > 15 && !showAllEvents" type="button" class="wk-link" @click="showAllEvents = true">Xem tất cả</button>
    </details>
  </article>
</template>

<style scoped>
.run { border: 1px solid var(--border); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.run-needs_info, .run-error { border-color: var(--ink); }
.run-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.run-badge { font-size: 12px; font-weight: 600; padding: 2px 10px; border-radius: 999px; background: var(--sunken); }
.run-queued .run-badge, .run-claimed .run-badge, .run-running .run-badge, .run-pushing .run-badge, .run-needs_info .run-badge { background: var(--ink); color: var(--ink-text); }
.run-error .run-badge { background: var(--danger-soft); color: var(--danger); }
.run-merged .run-badge { background: var(--success); color: var(--ink-text); }
.run-task { font-size: 13px; }
.run-facts { font-size: 13px; }
.run-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; overflow-wrap: anywhere; }
.run-summary p { margin: 4px 0 0; font-size: 13px; }
.run-files { margin: 4px 0 0; padding-left: 18px; max-height: 200px; overflow: auto; }
.run-out { max-height: 260px; overflow: auto; background: var(--sunken); padding: 8px; border-radius: 8px; font-size: 12px; white-space: pre-wrap; }
.run-ask { display: flex; flex-direction: column; gap: 6px; padding: 10px; border: 1px solid var(--border); border-radius: 12px; }
.run-ask p { margin: 0; font-size: 13px; }
.run-ask textarea { font: inherit; font-size: 13px; }
.run-events ol { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 320px; overflow: auto; }
.run-events li { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }
.bad { color: var(--danger); }
</style>
