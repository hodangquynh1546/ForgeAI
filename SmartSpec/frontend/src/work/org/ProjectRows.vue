<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { smartspecProjectOf } from '../projectMap'
import { METHODOLOGY_LABELS, PROJECT_ROLE_LABELS, PROJECT_STATUS_LABELS } from '../labels'

/** Dự án Công việc; bấm vào thì mở dự án tương ứng trong ứng dụng (đặc tả + công việc). */
defineProps({ projects: { type: Array, required: true }, showTeam: { type: Boolean, default: false } })
const router = useRouter()
const pending = ref(null)
const missing = ref(null)
async function open(p) {
  pending.value = p.id
  missing.value = null
  const ss = await smartspecProjectOf(p.id)
  pending.value = null
  if (ss) router.push(`/project/${ss}/work`)
  else missing.value = p.id
}
</script>

<template>
  <div class="wk-stack" style="gap: 0">
    <button v-for="p in projects" :key="p.id" type="button" class="wk-link-row" style="border: none; border-bottom: 1px solid var(--border); background: none; font: inherit; text-align: left; cursor: pointer; width: 100%" @click="open(p)">
      <div class="wk-stack" style="gap: 2px">
        <strong><span class="wk-key">{{ p.key }}</span> {{ p.name }}</strong>
        <span class="wk-muted wk-small">
          {{ METHODOLOGY_LABELS[p.methodology] }} · {{ p.memberCount }} thành viên<template v-if="showTeam"> · team {{ p.teamName }}</template><template v-if="p.myRole"> · bạn là {{ p.myRoles.map((r) => PROJECT_ROLE_LABELS[r]).join(', ') }}</template>
        </span>
        <span v-if="pending === p.id" class="wk-muted wk-small">Đang mở…</span>
        <span v-if="missing === p.id" class="wk-error-line">Dự án chưa xuất hiện bên Đặc tả (đang đồng bộ, thường dưới 1 phút). Thử lại sau ít phút.</span>
      </div>
      <span class="wk-badge" :class="`wk-status-${p.status.toLowerCase()}`">{{ PROJECT_STATUS_LABELS[p.status] }}</span>
    </button>
  </div>
</template>
