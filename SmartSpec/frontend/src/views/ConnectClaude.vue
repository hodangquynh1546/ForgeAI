<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'

const router = useRouter()
const toast = useToast()
// MCP chạy trong Lõi (/mcp/smartspec, sprint 6): cùng địa chỉ với API của ứng dụng (cổng chung), hoặc VITE_MCP_URL.
const API = (import.meta.env.VITE_BACKEND_URL ?? 'http://localhost:8000') || window.location.origin
const MCP_BASE = (import.meta.env.VITE_MCP_URL || API).replace(/\/$/, '')

const tokens = ref([])
const name = ref('Claude Code')
const busy = ref(false)
const fresh = ref(null) // token vừa tạo, chỉ hiện một lần

async function load() {
  try {
    const { data } = await axiosClient.get('/api/tokens')
    tokens.value = data.data ?? data
  } catch {
    toast.error('Không tải được danh sách token')
  }
}
async function create() {
  if (!name.value.trim()) return
  busy.value = true
  try {
    const { data } = await axiosClient.post('/api/tokens', { name: name.value.trim() })
    fresh.value = data.data ?? data
    await load()
  } catch (e) {
    toast.error(e?.response?.data?.message || 'Không tạo được token')
  } finally {
    busy.value = false
  }
}
async function revoke(t) {
  if (!await appConfirm(`Thu hồi token "${t.name}"? Claude đang dùng token này sẽ mất kết nối.`)) return
  try {
    await axiosClient.delete(`/api/tokens/${t.id}`)
    if (fresh.value?.id === t.id) fresh.value = null
    await load()
  } catch {
    toast.error('Không thu hồi được token')
  }
}
const command = computed(
  () => `claude mcp add --transport http smartspec ${MCP_BASE}/mcp/smartspec --header "Authorization: Bearer ${fresh.value?.token ?? '<TOKEN>'}"`,
)
const stdioConfig = computed(() =>
  JSON.stringify(
    { mcpServers: { smartspec: { command: 'npx', args: ['ts-node', '--transpile-only', '<đường-dẫn>/SmartSpec/backend/scripts/mcp-stdio.ts'], env: { SMARTSPEC_URL: API, SMARTSPEC_TOKEN: fresh.value?.token ?? '<TOKEN>' } } } },
    null, 2,
  ),
)
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Đã sao chép')
  } catch {
    toast.info('Hãy chọn và sao chép thủ công')
  }
}
const when = (d) => (d ? new Date(d).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : 'chưa dùng')
const activeCount = computed(() => tokens.value.length)
const mode = ref('http') // http | stdio
const EXAMPLES = [
  'Tạo dự án quản lý thư viện trong SmartSpec, viết use case, CSDL và sơ đồ tuần tự cho chức năng mượn sách.',
  'Đọc đặc tả dự án X trong SmartSpec rồi viết code cho use case Đăng nhập.',
  'Thêm test case cho các use case chưa có test trong dự án X.',
  'Chia các use case của dự án X thành story và task, giao cho các thành viên rồi tạo Sprint 1 trong 2 tuần.',
]
onMounted(load)
</script>

<template>
  <div class="cc">
    <button class="cc-back" type="button" @click="router.push('/dashboard')">
      <span class="material-symbols-outlined">arrow_back</span> Danh sách dự án
    </button>

    <header class="cc-hero">
      <span class="cc-hero-icon material-symbols-outlined" aria-hidden="true">hub</span>
      <div>
        <h1>Kết nối Claude</h1>
        <p>
          Cho Claude Code hoặc Claude Desktop trên máy bạn đọc và ghi đặc tả thẳng vào ForgeAI: use case, sơ đồ, CSDL, test case; và phân việc: story, task, sprint.
          Web tự cập nhật ngay khi Claude ghi xong từng phần.
        </p>
      </div>
      <span class="cc-status" :class="activeCount ? 'on' : 'off'">
        <span class="cc-dot" />{{ activeCount ? `${activeCount} token đang dùng` : 'Chưa kết nối' }}
      </span>
    </header>

    <section class="cc-rules" aria-label="Claude được và không được làm gì">
      <div><span class="material-symbols-outlined ok">check_circle</span>Chỉ làm trong các dự án bạn có quyền, với đúng quyền của bạn</div>
      <div><span class="material-symbols-outlined ok">check_circle</span>Mọi thay đổi vào bản nháp; chủ dự án duyệt rồi mới chốt</div>
      <div><span class="material-symbols-outlined ok">check_circle</span>Tạo/sửa task, sprint theo quyền của bạn ở mục Công việc; chỉ bắt đầu/kết thúc sprint khi bạn yêu cầu</div>
      <div><span class="material-symbols-outlined ok">check_circle</span>Dùng tài khoản Claude của bạn, không trừ credit AI của hệ thống</div>
      <div><span class="material-symbols-outlined warn">block</span>Theo giới hạn AI quản trị viên đặt: tắt AI hoặc dự án ngoài phạm vi thì Claude bị từ chối</div>
      <div><span class="material-symbols-outlined warn">block</span>Không xoá dự án, không đụng dự án ở thùng rác; dự án đang có Claude ghi thì không xoá được</div>
    </section>

    <ol class="cc-steps">
      <li class="cc-card">
        <div class="cc-step-head"><span class="cc-num">1</span><h2>Tạo token cá nhân</h2></div>
        <form class="cc-row" @submit.prevent="create">
          <input v-model="name" maxlength="60" placeholder="Tên token, ví dụ: Claude Code trên MacBook" aria-label="Tên token" />
          <button class="cc-btn primary" :disabled="busy || !name.trim()">
            <span class="material-symbols-outlined">key</span>{{ busy ? 'Đang tạo…' : 'Tạo token' }}
          </button>
        </form>

        <div v-if="fresh" class="cc-fresh" role="status">
          <p><span class="material-symbols-outlined">warning</span> Token chỉ hiện <b>một lần</b>. Sao chép và dán vào lệnh ở bước 2 ngay.</p>
          <div class="cc-code">
            <code>{{ fresh.token }}</code>
            <button class="cc-copy" type="button" title="Sao chép token" @click="copy(fresh.token)"><span class="material-symbols-outlined">content_copy</span></button>
          </div>
        </div>

        <ul class="cc-tokens">
          <li v-for="t in tokens" :key="t.id">
            <span class="material-symbols-outlined cc-token-icon">vpn_key</span>
            <div class="cc-token-main">
              <strong>{{ t.name }}</strong>
              <small>{{ t.prefix }}… · tạo {{ when(t.created_at) }} · dùng gần nhất: {{ when(t.last_used_at) }}</small>
            </div>
            <span class="cc-pill" :class="t.last_used_at ? 'on' : ''">{{ t.last_used_at ? 'Đã dùng' : 'Chưa dùng' }}</span>
            <button class="cc-btn danger small" type="button" @click="revoke(t)">Thu hồi</button>
          </li>
          <li v-if="!tokens.length" class="cc-empty">Chưa có token nào.</li>
        </ul>
      </li>

      <li class="cc-card">
        <div class="cc-step-head"><span class="cc-num">2</span><h2>Thêm vào Claude</h2></div>
        <div class="cc-seg" role="tablist" aria-label="Cách kết nối">
          <button type="button" role="tab" :aria-selected="mode === 'http'" :class="{ on: mode === 'http' }" @click="mode = 'http'">Claude Code (khuyên dùng)</button>
          <button type="button" role="tab" :aria-selected="mode === 'stdio'" :class="{ on: mode === 'stdio' }" @click="mode = 'stdio'">Cấu hình stdio</button>
        </div>
        <template v-if="mode === 'http'">
          <p class="cc-muted">Chạy lệnh này trong Terminal, rồi kiểm tra bằng <code>claude mcp list</code>.</p>
          <div class="cc-code">
            <code>{{ command }}</code>
            <button class="cc-copy" type="button" title="Sao chép lệnh" @click="copy(command)"><span class="material-symbols-outlined">content_copy</span></button>
          </div>
          <p class="cc-muted small">Máy chạy Claude phải truy cập được {{ MCP_BASE }}. Dùng qua mạng thì đặt sau HTTPS.</p>
        </template>
        <template v-else>
          <p class="cc-muted">Dùng khi không mở được kết nối HTTP: dán vào cấu hình MCP của Claude Desktop.</p>
          <div class="cc-code">
            <pre>{{ stdioConfig }}</pre>
            <button class="cc-copy" type="button" title="Sao chép cấu hình" @click="copy(stdioConfig)"><span class="material-symbols-outlined">content_copy</span></button>
          </div>
        </template>
      </li>

      <li class="cc-card">
        <div class="cc-step-head"><span class="cc-num">3</span><h2>Dùng thử</h2></div>
        <p class="cc-muted">Mở <code>claude</code> trong Terminal rồi nói, ví dụ:</p>
        <ul class="cc-examples">
          <li v-for="e in EXAMPLES" :key="e">
            <span>“{{ e }}”</span>
            <button class="cc-copy" type="button" title="Sao chép câu lệnh" @click="copy(e)"><span class="material-symbols-outlined">content_copy</span></button>
          </li>
        </ul>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.cc { max-width: 880px; margin: 0 auto; padding: 28px var(--gutter, 24px) 48px; color: var(--text); }
.cc-back { display: inline-flex; align-items: center; gap: 6px; background: none; border: none; color: var(--muted); cursor: pointer; padding: 4px 0; font-size: 13px; }
.cc-back:hover { color: var(--text); }
.cc-back .material-symbols-outlined { font-size: 18px; }
.cc-hero { display: grid; grid-template-columns: auto 1fr auto; gap: 16px; align-items: start; margin: 14px 0 18px; }
.cc-hero-icon { width: 48px; height: 48px; display: grid; place-items: center; border-radius: 12px; background: var(--ink); color: var(--ink-text); font-size: 26px; }
.cc-hero h1 { font-family: var(--font-display); font-size: 1.8rem; margin: 0 0 4px; }
.cc-hero p { margin: 0; color: var(--muted); line-height: 1.55; font-size: 14px; }
.cc-status { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; font-size: 12.5px; white-space: nowrap; }
.cc-status.on { background: var(--success-soft); color: var(--success); }
.cc-status.off { background: var(--sunken); color: var(--muted); }
.cc-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
.cc-rules { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; margin-bottom: 18px; font-size: 13px; color: var(--muted); }
.cc-rules div { display: flex; gap: 8px; align-items: flex-start; line-height: 1.45; }
.cc-rules .material-symbols-outlined { font-size: 18px; }
.cc-rules .ok { color: var(--success); }
.cc-rules .warn { color: var(--danger); }
.cc-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
.cc-card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 18px 20px; }
.cc-step-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.cc-step-head h2 { margin: 0; font-size: 1.02rem; }
.cc-num { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--ink); color: var(--ink-text); font-size: 13px; font-weight: 600; }
.cc-row { display: flex; gap: 8px; }
.cc-row input { flex: 1; padding: 10px 12px; border: 1px solid var(--border-strong); border-radius: 10px; background: var(--bg); color: var(--text); font-size: 14px; }
.cc-row input:focus { outline: none; border-color: var(--ink); }
.cc-btn { display: inline-flex; align-items: center; gap: 6px; border-radius: 10px; padding: 9px 16px; cursor: pointer; border: 1px solid var(--border-strong); background: var(--surface); color: var(--text); font-size: 13px; font-weight: 500; white-space: nowrap; }
.cc-btn .material-symbols-outlined { font-size: 18px; }
.cc-btn.primary { background: var(--ink); color: var(--ink-text); border-color: var(--ink); }
.cc-btn.primary:disabled { opacity: 0.5; cursor: default; }
.cc-btn.danger { color: var(--danger); border-color: transparent; background: var(--danger-soft); }
.cc-btn.small { padding: 6px 12px; font-size: 12.5px; }
.cc-fresh { margin-top: 14px; background: var(--warning-soft); border-radius: 10px; padding: 12px 14px; }
.cc-fresh p { margin: 0 0 8px; color: var(--warning); display: flex; align-items: center; gap: 6px; font-size: 13px; }
.cc-fresh .material-symbols-outlined { font-size: 18px; }
.cc-code { position: relative; background: var(--sunken); border: 1px solid var(--border); border-radius: 10px; padding: 12px 44px 12px 14px; margin-top: 8px; }
.cc-code code, .cc-code pre { display: block; margin: 0; font-size: 12.5px; line-height: 1.55; white-space: pre-wrap; word-break: break-all; color: var(--text); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.cc-copy { position: absolute; top: 8px; right: 8px; width: 30px; height: 30px; display: grid; place-items: center; border: none; border-radius: 8px; background: transparent; color: var(--muted); cursor: pointer; }
.cc-copy:hover { background: var(--surface); color: var(--text); }
.cc-copy .material-symbols-outlined { font-size: 17px; }
.cc-tokens { list-style: none; margin: 14px 0 0; padding: 0; }
.cc-tokens li { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid var(--border); }
.cc-token-icon { color: var(--muted); font-size: 20px; }
.cc-token-main { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.cc-token-main small { color: var(--muted); font-size: 12px; }
.cc-pill { font-size: 11.5px; padding: 2px 9px; border-radius: 999px; background: var(--sunken); color: var(--muted); }
.cc-pill.on { background: var(--success-soft); color: var(--success); }
.cc-empty { color: var(--muted); font-size: 13px; }
.cc-seg { display: inline-flex; background: var(--sunken); border-radius: 10px; padding: 3px; margin-bottom: 10px; }
.cc-seg button { border: none; background: none; padding: 6px 14px; border-radius: 8px; font-size: 13px; color: var(--muted); cursor: pointer; }
.cc-seg button.on { background: var(--surface); color: var(--text); box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08); }
.cc-muted { color: var(--muted); font-size: 13px; margin: 0; line-height: 1.5; }
.cc-muted.small { font-size: 12px; margin-top: 8px; }
.cc-muted code { background: var(--sunken); padding: 1px 6px; border-radius: 4px; }
.cc-examples { list-style: none; margin: 10px 0 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.cc-examples li { position: relative; background: var(--sunken); border-radius: 10px; padding: 10px 44px 10px 14px; font-size: 13px; line-height: 1.5; }
@media (max-width: 720px) {
  .cc-hero { grid-template-columns: auto 1fr; }
  .cc-status { grid-column: 1 / -1; justify-self: start; }
  .cc-rules { grid-template-columns: 1fr; }
  .cc-row { flex-direction: column; }
}
</style>
