<script setup>
import { appConfirm } from '@/utils/dialog'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Tình trạng các thành phần của ForgeAI cho quản trị viên: Lõi (API Đặc tả), Công việc (WorkHub qua proxy /wh) và
 * ForgeBridge (chỉ còn dùng khi chưa chuyển sang giai đoạn 2, `workhubIntegration` của `/api/admin/system/info`).
 * Kèm hàng đợi sự kiện Lõi → Công việc (`/api/admin/core-events`, nút đồng bộ lại toàn bộ).
 */
const BRIDGE = (import.meta.env.VITE_BRIDGE_URL || 'http://localhost:8090').replace(/\/$/, '')

const services = ref([
  { key: 'spec', name: 'Đặc tả (SmartSpec API)', state: 'checking', ms: null, detail: '' },
  { key: 'work', name: 'Công việc (WorkHub)', state: 'checking', ms: null, detail: '' },
  { key: 'bridge', name: 'Cầu nối đồng bộ (ForgeBridge)', state: 'checking', ms: null, detail: '' },
])
const checkedAt = ref(null)
const bridgeMode = ref(null) // true: ForgeBridge còn đồng bộ; false: Lõi sở hữu dữ liệu, Bridge đã tắt
const events = ref(null)
const eventsError = ref(null)
const resyncing = ref(false)
const resyncNote = ref('')

async function timed(fn) {
  const t = performance.now()
  try {
    const detail = await fn()
    return { state: 'up', ms: Math.round(performance.now() - t), detail: detail || '' }
  } catch (e) {
    return { state: 'down', ms: null, detail: e?.message || 'Không phản hồi' }
  }
}

const probes = {
  spec: async () => {
    const { data } = await axiosClient.get('/api/admin/system/info')
    const info = data?.data ?? data
    bridgeMode.value = info?.workhubIntegration !== false
    if (info?.mongo && info.mongo !== 'connected') throw new Error('Mất kết nối MongoDB')
    return info?.uptimeSeconds ? `Chạy ${Math.round(info.uptimeSeconds / 3600)} giờ` : ''
  },
  work: async () => {
    const r = await fetch('/wh/actuator/health', { cache: 'no-store' })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const body = await r.json().catch(() => ({}))
    if (body.status && body.status !== 'UP') throw new Error(`Trạng thái ${body.status}`)
    return ''
  },
  // ForgeBridge không bật CORS cho /health: chế độ no-cors chỉ cho biết có kết nối được hay không.
  bridge: async () => {
    await fetch(`${BRIDGE}/health`, { mode: 'no-cors', cache: 'no-store' })
    return BRIDGE
  },
}

async function loadEvents() {
  eventsError.value = null
  try {
    const { data } = await axiosClient.get('/api/admin/core-events')
    events.value = data?.data ?? null
  } catch (e) {
    eventsError.value = e.response?.data?.message || 'Không đọc được hàng đợi sự kiện'
  }
}
async function resync() {
  if (!await appConfirm('Gửi lại toàn bộ người dùng và dự án sang module Công việc?')) return
  resyncing.value = true
  resyncNote.value = ''
  try {
    const { data } = await axiosClient.post('/api/admin/core-events/resync')
    const d = data?.data ?? {}
    resyncNote.value = `Đã xếp hàng ${d.users ?? 0} người dùng và ${d.projects ?? 0} dự án.`
    await loadEvents()
  } catch (e) {
    resyncNote.value = e.response?.data?.message || 'Không đồng bộ lại được'
  } finally {
    resyncing.value = false
  }
}

async function check() {
  for (const s of services.value) s.state = 'checking'
  await Promise.all(
    services.value.map(async (s) => Object.assign(s, await timed(probes[s.key]))),
  )
  // Giai đoạn 2: Bridge tắt là bình thường, không phải sự cố.
  const bridge = services.value.find((s) => s.key === 'bridge')
  if (bridgeMode.value === false && bridge.state === 'down') Object.assign(bridge, { state: 'off', detail: 'Đã tắt: Lõi đồng bộ trực tiếp' })
  loadEvents()
  checkedAt.value = new Date()
}

let timer = null
onMounted(() => {
  check()
  timer = setInterval(check, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

const STATE_TEXT = { up: 'Hoạt động', down: 'Không kết nối được', checking: 'Đang kiểm tra…', off: 'Không dùng' }
const PENDING = [
  'Danh sách workspace, team, dự án bên Công việc của toàn hệ thống',
  'Trạng thái liên kết của từng dự án (Lõi ↔ Công việc) cho mọi người dùng',
]
</script>

<template>
  <section class="platform">
    <div class="platform-head">
      <h2><span class="material-symbols-outlined">hub</span> Hệ thống ForgeAI</h2>
      <div class="platform-actions">
        <span v-if="checkedAt" class="muted">Kiểm tra lúc {{ checkedAt.toLocaleTimeString('vi-VN') }}</span>
        <button type="button" class="btn-ghost" @click="check">
          <span class="material-symbols-outlined">refresh</span> Kiểm tra lại
        </button>
      </div>
    </div>

    <div class="svc-grid">
      <div v-for="s in services" :key="s.key" class="svc" :class="s.state">
        <span class="dot" aria-hidden="true"></span>
        <div class="svc-body">
          <strong>{{ s.name }}</strong>
          <span class="muted">
            {{ STATE_TEXT[s.state] }}<template v-if="s.ms !== null"> · {{ s.ms }} ms</template>
            <template v-if="s.detail"> · {{ s.detail }}</template>
          </span>
        </div>
      </div>
    </div>

    <div class="platform-cols">
      <div class="box">
        <h3>Lối tắt</h3>
        <router-link to="/org" class="link-row"><span class="material-symbols-outlined">domain</span> Workspace và team của bạn</router-link>
        <router-link to="/notifications" class="link-row"><span class="material-symbols-outlined">notifications</span> Thông báo</router-link>
        <router-link to="/connect-claude" class="link-row"><span class="material-symbols-outlined">smart_toy</span> Kết nối Claude (MCP)</router-link>
      </div>
      <div class="box">
        <h3>Đồng bộ Lõi → Công việc
          <span class="tag">{{ bridgeMode === null ? '…' : bridgeMode ? 'Qua ForgeBridge' : 'Lõi trực tiếp' }}</span>
        </h3>
        <p v-if="eventsError" class="muted">{{ eventsError }}</p>
        <template v-else-if="events">
          <p v-if="!events.enabled" class="muted">
            Hàng đợi sự kiện chưa bật (CORE_EVENTS_ENABLED). Dữ liệu đang đồng bộ qua ForgeBridge; xem
            <code>docs/ops/phase2-cutover.md</code> để chuyển hẳn sang Lõi.
          </p>
          <template v-else>
            <ul>
              <li>Đang chờ gửi: <strong>{{ events.pending }}</strong></li>
              <li :class="{ bad: events.failing }">Đang lỗi, sẽ thử lại: <strong>{{ events.failing }}</strong></li>
              <li>Đã gửi trong 24 giờ: <strong>{{ events.sentLastDay }}</strong></li>
            </ul>
            <ul v-if="events.errors?.length" class="errs">
              <li v-for="e in events.errors.slice(0, 5)" :key="e._id">{{ e.type === 'user' ? 'Người dùng' : 'Dự án' }} {{ e.entity_id }} · {{ e.attempts }} lần: {{ e.last_error }}</li>
            </ul>
            <button type="button" class="btn-ghost" :disabled="resyncing" @click="resync">
              <span class="material-symbols-outlined">sync</span> {{ resyncing ? 'Đang xếp hàng…' : 'Đồng bộ lại toàn bộ' }}
            </button>
            <p v-if="resyncNote" class="muted">{{ resyncNote }}</p>
          </template>
        </template>
      </div>
      <div class="box">
        <h3>Quản trị phần Công việc <span class="tag">Chờ API Lõi</span></h3>
        <ul>
          <li v-for="p in PENDING" :key="p">{{ p }}</li>
        </ul>
      </div>
    </div>
  </section>
</template>

<style scoped>
.platform {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 18px 20px;
  margin-bottom: 24px;
}
.platform-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
.platform-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; color: var(--text); }
.platform-actions { display: flex; align-items: center; gap: 10px; }
.muted { color: var(--muted); font-size: 12px; }
.btn-ghost {
  display: inline-flex; align-items: center; gap: 4px; height: 30px; padding: 0 10px; font-size: 13px;
  border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); cursor: pointer;
}
.btn-ghost .material-symbols-outlined { font-size: 16px; }
.svc-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin-bottom: 14px; }
.svc { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); }
.svc-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.svc-body strong { font-size: 13px; color: var(--text); }
.svc-body .muted { overflow-wrap: break-word; }
.dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 4px; flex: none; background: var(--muted); }
.svc.up .dot { background: var(--success); }
.svc.down .dot { background: var(--danger); }
.svc.down { border-color: var(--danger); }
.svc.off .dot { background: var(--border); }
.box p { margin: 0 0 8px; font-size: 13px; }
.box li.bad { color: var(--danger); }
.box .errs { font-size: 12px; overflow-wrap: break-word; }
.box code { font-size: 12px; }
.platform-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
.box h3 { display: flex; align-items: center; gap: 8px; font-size: 13px; margin: 0 0 8px; color: var(--text); }
.box ul { margin: 0; padding-left: 18px; color: var(--muted); font-size: 13px; line-height: 1.7; }
.tag { font-size: 11px; font-weight: 500; padding: 1px 6px; border: 1px solid var(--border); border-radius: 4px; color: var(--muted); }
.link-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 13px; color: var(--text); text-decoration: none; }
.link-row:hover { text-decoration: underline; }
.link-row .material-symbols-outlined { font-size: 18px; color: var(--muted); }
</style>
