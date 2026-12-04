<script setup>
import { appConfirm } from '@/utils/dialog'
import { computed, onMounted, reactive, ref } from 'vue'
import axiosClient from '@/utils/axiosClient'

/**
 * Nhóm tài nguyên AI của Cổng AI (`/api/ai/admin/groups`, chỉ ADMIN): gom key Claude thành nhóm, gán nhóm cho người
 * dùng hoặc dự án (Cổng AI chọn nhóm theo người → dự án → nhóm mặc định), đặt model mặc định, số lượt agent chạy cùng
 * lúc và hạn mức tháng (theo người và cả nhóm; vượt thì chặn hoặc chỉ cảnh báo). Phần đã dùng/còn lại lấy từ
 * `/groups-remaining`. Một người/dự án chỉ thuộc một nhóm: gán vào nhóm này thì backend gỡ khỏi nhóm cũ.
 */
const emit = defineEmits(['changed'])
const groups = ref(null)
const remaining = ref({})
const error = ref(null)
const refs = reactive({ keys: [], users: [], projects: [], models: [] })

const list = (r) => (Array.isArray(r?.data?.data) ? r.data.data : [])
async function load() {
  error.value = null
  try {
    const [g, rem] = await Promise.all([axiosClient.get('/api/ai/admin/groups'), axiosClient.get('/api/ai/admin/groups-remaining')])
    groups.value = list(g)
    remaining.value = Object.fromEntries(list(rem).map((x) => [x.id, x]))
  } catch (e) {
    error.value = e.response?.data?.message || 'Không tải được nhóm tài nguyên AI'
    groups.value = []
  }
}
async function loadRefs() {
  const [k, u, p, m] = await Promise.allSettled([
    axiosClient.get('/api/keys'),
    axiosClient.get('/api/users'),
    axiosClient.get('/api/projects/admin/all'),
    axiosClient.get('/api/ai/admin/pricing'),
  ])
  const ok = (r) => (r.status === 'fulfilled' ? r.value : null)
  refs.keys = list(ok(k)).filter((x) => x.provider === 'claude').map((x) => ({ id: x.id ?? x._id, label: x.display_name || x.key_value, active: x.is_active }))
  refs.users = list(ok(u)).map((x) => ({ id: x.id ?? x._id, label: x.name ? `${x.name} · ${x.email}` : x.email }))
  refs.projects = list(ok(p)).filter((x) => !x.isTrashed).map((x) => ({ id: x.id ?? x._id, label: x.owner?.email ? `${x.name} · ${x.owner.email}` : x.name }))
  refs.models = Object.keys(ok(m)?.data?.data ?? {})
}
onMounted(() => {
  load()
  loadRefs()
})

const nameOf = (kind, id) => refs[kind].find((x) => x.id === String(id))?.label ?? '…'

// ---- form tạo/sửa
const editing = ref(null) // null | 'new' | id
const form = reactive({})
const filter = reactive({ users: '', projects: '' })
const saving = ref(false)
const formError = ref(null)
const blank = () => ({
  name: '', description: '', isDefault: false, keyIds: [], userIds: [], projectIds: [], defaultModel: '', maxConcurrentRuns: 1,
  quota: { userTokens: '', userCostUsd: '', userRuns: '', groupTokens: '', groupCostUsd: '', onExceed: 'block' },
})
function open(g) {
  formError.value = null
  filter.users = ''
  filter.projects = ''
  if (!g) {
    Object.assign(form, blank())
    editing.value = 'new'
    return
  }
  const q = g.quota ?? {}
  const v = (x) => (x == null ? '' : x)
  Object.assign(form, {
    name: g.name, description: g.description ?? '', isDefault: !!g.is_default,
    keyIds: (g.key_ids ?? []).map(String), userIds: (g.user_ids ?? []).map(String), projectIds: (g.project_ids ?? []).map(String),
    defaultModel: g.default_model ?? '', maxConcurrentRuns: g.max_concurrent_runs ?? 1,
    quota: { userTokens: v(q.user_tokens), userCostUsd: v(q.user_cost_usd), userRuns: v(q.user_runs), groupTokens: v(q.group_tokens), groupCostUsd: v(q.group_cost_usd), onExceed: q.on_exceed ?? 'block' },
  })
  editing.value = String(g._id)
}
const shown = (kind) => computed(() => {
  const f = filter[kind].trim().toLowerCase()
  const picked = new Set(kind === 'users' ? form.userIds : form.projectIds)
  return refs[kind].filter((x) => picked.has(x.id) || !f || x.label.toLowerCase().includes(f)).slice(0, 60)
})
const shownUsers = shown('users')
const shownProjects = shown('projects')

async function save() {
  saving.value = true
  formError.value = null
  const q = form.quota
  const n = (x) => (x === '' || x == null ? null : Number(x))
  const body = { ...form, defaultModel: form.defaultModel || null, quota: { userTokens: n(q.userTokens), userCostUsd: n(q.userCostUsd), userRuns: n(q.userRuns), groupTokens: n(q.groupTokens), groupCostUsd: n(q.groupCostUsd), onExceed: q.onExceed } }
  try {
    if (editing.value === 'new') await axiosClient.post('/api/ai/admin/groups', body)
    else await axiosClient.put(`/api/ai/admin/groups/${editing.value}`, body)
    editing.value = null
    await load()
    emit('changed')
  } catch (e) {
    formError.value = e.response?.data?.message || 'Không lưu được nhóm'
  } finally {
    saving.value = false
  }
}
async function remove(g) {
  if (!await appConfirm(`Xoá nhóm "${g.name}"? Người dùng và dự án của nhóm sẽ dùng nhóm mặc định.`)) return
  try {
    await axiosClient.delete(`/api/ai/admin/groups/${g._id}`)
    await load()
    emit('changed')
  } catch (e) {
    error.value = e.response?.data?.message || 'Không xoá được nhóm'
  }
}

const fmt = (n) => (n ?? 0).toLocaleString('vi-VN')
const usd = (n) => `$${(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })}`
const pct = (r) => Math.min(100, Math.round((r ?? 0) * 100))
function limits(g) {
  const q = g.quota ?? {}
  const parts = []
  if (q.user_tokens) parts.push(`${fmt(q.user_tokens)} token`)
  if (q.user_cost_usd) parts.push(usd(q.user_cost_usd))
  if (q.user_runs) parts.push(`${fmt(q.user_runs)} lượt agent`)
  return parts.length ? `Mỗi người/tháng: ${parts.join(', ')}` : 'Mỗi người: không giới hạn'
}
</script>

<template>
  <section class="groups">
    <div class="groups-head">
      <h2><span class="material-symbols-outlined">account_tree</span> Nhóm tài nguyên và hạn mức AI</h2>
      <button v-if="!editing" type="button" class="btn-ink" @click="open(null)">
        <span class="material-symbols-outlined">add</span> Tạo nhóm
      </button>
    </div>
    <p class="muted small intro">
      Cổng AI chọn nhóm theo thứ tự: nhóm của người dùng → nhóm của dự án → nhóm mặc định. Hạn mức tính theo tháng (giờ Việt Nam);
      đạt 80% thì có cảnh báo.
    </p>
    <p v-if="error" class="err">{{ error }}</p>

    <form v-if="editing" class="form" @submit.prevent="save">
      <h3>{{ editing === 'new' ? 'Nhóm mới' : `Sửa nhóm ${form.name}` }}</h3>
      <div class="grid">
        <label>Tên nhóm<input v-model="form.name" required maxlength="100" /></label>
        <label>Model mặc định
          <select v-model="form.defaultModel">
            <option value="">Theo cấu hình hệ thống</option>
            <option v-for="m in refs.models" :key="m" :value="m">{{ m }}</option>
          </select>
        </label>
        <label class="wide">Mô tả<input v-model="form.description" maxlength="1000" /></label>
        <label>Lượt agent chạy cùng lúc mỗi người<input v-model.number="form.maxConcurrentRuns" type="number" min="1" max="10" /></label>
        <label class="check"><input v-model="form.isDefault" type="checkbox" /> Nhóm mặc định (cho người và dự án chưa thuộc nhóm nào)</label>
      </div>

      <fieldset>
        <legend>Hạn mức mỗi tháng (để trống = không giới hạn)</legend>
        <div class="grid">
          <label>Token mỗi người<input v-model="form.quota.userTokens" type="number" min="0" /></label>
          <label>Chi phí mỗi người (USD)<input v-model="form.quota.userCostUsd" type="number" min="0" step="0.01" /></label>
          <label>Lượt agent mỗi người<input v-model="form.quota.userRuns" type="number" min="0" /></label>
          <label>Token cả nhóm<input v-model="form.quota.groupTokens" type="number" min="0" /></label>
          <label>Chi phí cả nhóm (USD)<input v-model="form.quota.groupCostUsd" type="number" min="0" step="0.01" /></label>
          <label>Khi vượt hạn mức
            <select v-model="form.quota.onExceed">
              <option value="block">Chặn lệnh gọi mới</option>
              <option value="warn">Chỉ cảnh báo</option>
            </select>
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>API key Claude của nhóm</legend>
        <p v-if="!refs.keys.length" class="muted small">Chưa có key Claude nào. Thêm ở mục API Keys.</p>
        <label v-for="k in refs.keys" :key="k.id" class="check">
          <input v-model="form.keyIds" type="checkbox" :value="k.id" /> {{ k.label }}<span v-if="!k.active" class="muted"> (đang tắt)</span>
        </label>
      </fieldset>

      <div class="grid two">
        <fieldset>
          <legend>Người dùng ({{ form.userIds.length }})</legend>
          <input v-model="filter.users" class="search" placeholder="Tìm theo tên hoặc email" aria-label="Tìm người dùng" />
          <div class="picks">
            <label v-for="u in shownUsers" :key="u.id" class="check"><input v-model="form.userIds" type="checkbox" :value="u.id" /> {{ u.label }}</label>
          </div>
        </fieldset>
        <fieldset>
          <legend>Dự án ({{ form.projectIds.length }})</legend>
          <input v-model="filter.projects" class="search" placeholder="Tìm dự án" aria-label="Tìm dự án" />
          <div class="picks">
            <label v-for="p in shownProjects" :key="p.id" class="check"><input v-model="form.projectIds" type="checkbox" :value="p.id" /> {{ p.label }}</label>
          </div>
        </fieldset>
      </div>

      <p v-if="formError" class="err">{{ formError }}</p>
      <div class="actions">
        <button type="submit" class="btn-ink" :disabled="saving">{{ saving ? 'Đang lưu…' : 'Lưu nhóm' }}</button>
        <button type="button" class="btn-ghost" :disabled="saving" @click="editing = null">Huỷ</button>
      </div>
    </form>

    <p v-if="groups === null" class="muted">Đang tải…</p>
    <p v-else-if="!groups.length && !editing" class="muted">
      Chưa có nhóm nào: mọi lệnh gọi dùng key hoạt động bất kỳ và không có hạn mức. Tạo một nhóm mặc định để bắt đầu kiểm soát.
    </p>
    <div v-else class="cards">
      <article v-for="g in groups" :key="g._id" class="card">
        <div class="card-head">
          <strong>{{ g.name }}</strong>
          <span v-if="g.is_default" class="tag">Mặc định</span>
          <span class="spacer"></span>
          <button type="button" class="btn-ghost sm" @click="open(g)">Sửa</button>
          <button type="button" class="btn-ghost sm danger" @click="remove(g)">Xoá</button>
        </div>
        <p v-if="g.description" class="muted small">{{ g.description }}</p>
        <template v-if="remaining[g._id]">
          <div v-if="remaining[g._id].limitTokens || remaining[g._id].limitCostUsd" class="meter" :class="{ warn: remaining[g._id].ratio >= 0.8, over: remaining[g._id].ratio >= 1 }">
            <span class="meter-bar"><span :style="{ width: `${pct(remaining[g._id].ratio)}%` }"></span></span>
            <span class="small">
              Cả nhóm tháng này: {{ fmt(remaining[g._id].used.tokens) }}<template v-if="remaining[g._id].limitTokens">/{{ fmt(remaining[g._id].limitTokens) }}</template> token ·
              {{ usd(remaining[g._id].used.costUsd) }}<template v-if="remaining[g._id].limitCostUsd">/{{ usd(remaining[g._id].limitCostUsd) }}</template>
              ({{ pct(remaining[g._id].ratio) }}%)
            </span>
          </div>
          <p v-else class="small muted">Cả nhóm tháng này: {{ fmt(remaining[g._id].used.tokens) }} token · {{ usd(remaining[g._id].used.costUsd) }} (không giới hạn)</p>
        </template>
        <p class="small">{{ limits(g) }} · vượt thì {{ g.quota?.on_exceed === 'warn' ? 'chỉ cảnh báo' : 'chặn' }}</p>
        <p class="small muted">
          {{ g.key_ids?.length ?? 0 }} key<template v-if="remaining[g._id]"> ({{ remaining[g._id].activeKeys }} hoạt động)</template> ·
          model {{ g.default_model || 'mặc định' }} · {{ g.max_concurrent_runs ?? 1 }} lượt agent cùng lúc
        </p>
        <p v-if="g.user_ids?.length" class="small"><span class="muted">Người dùng:</span> {{ g.user_ids.map((id) => nameOf('users', id)).join(', ') }}</p>
        <p v-if="g.project_ids?.length" class="small"><span class="muted">Dự án:</span> {{ g.project_ids.map((id) => nameOf('projects', id)).join(', ') }}</p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.groups { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 18px 20px; margin-bottom: 24px; }
.groups-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.groups-head h2 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; color: var(--text); }
.intro { margin: 6px 0 12px; }
.muted { color: var(--muted); }
.small { font-size: 12px; }
.err { color: var(--danger); font-size: 13px; }
.btn-ink, .btn-ghost {
  display: inline-flex; align-items: center; gap: 4px; height: 32px; padding: 0 12px; font-size: 13px; border-radius: var(--radius-sm); cursor: pointer;
}
.btn-ink { background: var(--ink); color: var(--ink-text); border: 1px solid var(--ink); }
.btn-ink .material-symbols-outlined { font-size: 16px; }
.btn-ghost { background: var(--surface); color: var(--text); border: 1px solid var(--border); }
.btn-ghost.sm { height: 26px; padding: 0 8px; font-size: 12px; }
.btn-ghost.danger { color: var(--danger); }
button:disabled { opacity: 0.5; cursor: default; }
.form { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 14px; margin-bottom: 14px; display: flex; flex-direction: column; gap: 12px; }
.form h3 { margin: 0; font-size: 14px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
.grid.two { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.grid label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
.grid label.wide { grid-column: 1 / -1; }
.grid input, .grid select, .search { font: inherit; font-size: 13px; padding: 7px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--surface); color: var(--text); }
label.check { display: flex; flex-direction: row; align-items: center; gap: 6px; font-size: 13px; color: var(--text); }
fieldset { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 10px 12px; margin: 0; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
legend { font-size: 12px; color: var(--muted); padding: 0 4px; }
.picks { max-height: 180px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.actions { display: flex; gap: 8px; }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
.card { border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 12px; display: flex; flex-direction: column; gap: 6px; background: var(--bg); }
.card p { margin: 0; }
.card-head { display: flex; align-items: center; gap: 8px; }
.spacer { flex: 1; }
.tag { font-size: 11px; padding: 1px 6px; border-radius: 4px; background: var(--ink); color: var(--ink-text); }
.meter { display: flex; flex-direction: column; gap: 4px; }
.meter-bar { display: block; height: 6px; background: var(--sunken); border-radius: 3px; overflow: hidden; }
.meter-bar span { display: block; height: 100%; background: var(--ink); }
.meter.over .meter-bar span { background: var(--danger); }
.meter.over .small { color: var(--danger); }
</style>
