<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Tình trạng các thành phần của ForgeAI cho quản trị viên: API Đặc tả (SmartSpec), Công việc (WorkHub qua proxy /wh)
 * và cầu nối ForgeBridge. Phần quản trị bên Công việc (workspace, khoá tài khoản hai bên, trạng thái liên kết từng dự án)
 * cần API của Lõi (devB) nên mới chỉ liệt kê.
 */
const BRIDGE = (import.meta.env.VITE_BRIDGE_URL || 'http://localhost:8090').replace(/\/$/, '')

const services = ref([
  { key: 'spec', name: 'Đặc tả (SmartSpec API)', state: 'checking', ms: null, detail: '' },
  { key: 'work', name: 'Công việc (WorkHub)', state: 'checking', ms: null, detail: '' },
  { key: 'bridge', name: 'Cầu nối đồng bộ (ForgeBridge)', state: 'checking', ms: null, detail: '' },
])
const checkedAt = ref(null)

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

async function check() {
  for (const s of services.value) s.state = 'checking'
  await Promise.all(
    services.value.map(async (s) => Object.assign(s, await timed(probes[s.key]))),
  )
  checkedAt.value = new Date()
}

let timer = null
onMounted(() => {
  check()
  timer = setInterval(check, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))

const STATE_TEXT = { up: 'Hoạt động', down: 'Không kết nối được', checking: 'Đang kiểm tra…' }
const PENDING = [
  'Danh sách workspace, team, dự án bên Công việc của toàn hệ thống',
  'Khoá/mở khoá tài khoản đồng thời ở cả Đặc tả và Công việc',
  'Trạng thái liên kết và lần đồng bộ gần nhất của từng dự án',
  'Hạn mức dùng AI theo người dùng và dự án',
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
.svc-body .muted { overflow-wrap: anywhere; }
.dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 4px; flex: none; background: var(--muted); }
.svc.up .dot { background: var(--success); }
.svc.down .dot { background: var(--danger); }
.svc.down { border-color: var(--danger); }
.platform-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 14px; }
.box h3 { display: flex; align-items: center; gap: 8px; font-size: 13px; margin: 0 0 8px; color: var(--text); }
.box ul { margin: 0; padding-left: 18px; color: var(--muted); font-size: 13px; line-height: 1.7; }
.tag { font-size: 11px; font-weight: 500; padding: 1px 6px; border: 1px solid var(--border); border-radius: 4px; color: var(--muted); }
.link-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 13px; color: var(--text); text-decoration: none; }
.link-row:hover { text-decoration: underline; }
.link-row .material-symbols-outlined { font-size: 18px; color: var(--muted); }
</style>
