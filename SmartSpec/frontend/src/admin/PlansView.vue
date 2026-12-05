<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useToast } from 'vue-toastification'
import axiosClient from '@/utils/axiosClient'
import { appConfirm } from '@/utils/dialog'
import AiPolicyEditor from './AiPolicyEditor.vue'
import { METRIC_LABELS, PERIOD_LABELS, apiError, fmtNumber, fmtUsd } from './shared'

/**
 * Gói tài khoản: Basic / Premium / Pro (tạo sẵn, sửa được) và gói tự thêm. Mỗi gói = giá tháng, số dự án tối đa, bật/tắt AI
 * và trần AI theo ngày/tuần/tháng. Gán gói cho tài khoản ở trang Người dùng; sửa gói áp lại cho mọi tài khoản đang dùng.
 * Tài khoản sửa riêng = "Tuỳ chỉnh". Bảng tính giá (`/api/admin/pricing`, `/plans/quote`) gợi ý giá cho cấu hình bất kỳ.
 */
const toast = useToast()
const plans = ref(null)
const pricing = ref(null)
const failure = ref(null)

async function load() {
  try {
    const { data } = await axiosClient.get('/api/admin/plans')
    plans.value = data.data.plans
    pricing.value = data.data.pricing
    priceForm.value = { ...data.data.pricing }
    failure.value = null
  } catch (e) {
    failure.value = apiError(e, 'Không tải được danh sách gói')
    plans.value ??= []
  }
}
onMounted(load)

const money = (v) => `${fmtNumber(v)} ${pricing.value?.currency ?? 'VND'}`
const limitText = (p) => {
  const parts = []
  for (const k of Object.keys(PERIOD_LABELS)) {
    for (const [m, v] of Object.entries(p.limits?.[k] ?? {})) {
      if (v === null || v === undefined) continue
      parts.push(`${METRIC_LABELS[m]} ${m === 'cost_usd' ? fmtUsd(v) : fmtNumber(v)}/${{ day: 'ngày', week: 'tuần', month: 'tháng' }[k]}`)
    }
  }
  return parts
}

// ---- sửa / tạo gói ----
// Form luôn mở: mặc định là "Tạo gói mới"; bấm Sửa ở một gói thì form chuyển sang sửa gói đó, lưu/huỷ thì quay lại tạo mới.
const editing = ref(null) // { id?, name, description, monthlyPrice, maxProjects, policy }
const saving = ref(false)
const toPolicy = (p) => ({ aiEnabled: p?.aiEnabled !== false, projectScope: 'all', projectIds: [], limits: { day: {}, week: {}, month: {}, ...(p?.limits ?? {}) }, note: '' })
function startNew() {
  editing.value = { name: '', description: '', monthlyPrice: '', maxProjects: '', policy: toPolicy(null) }
}
startNew()
function startEdit(p) {
  window.scrollTo({ top: 0, behavior: 'smooth' })
  editing.value = { id: p.id, users: p.users, name: p.name, description: p.description, monthlyPrice: p.monthlyPrice, maxProjects: p.maxProjects ?? '', policy: toPolicy(p) }
}
const bodyOf = (e) => ({
  name: e.name,
  description: e.description,
  monthlyPrice: e.monthlyPrice === '' ? 0 : Number(e.monthlyPrice),
  maxProjects: e.maxProjects === '' || e.maxProjects === null ? null : Number(e.maxProjects),
  aiEnabled: e.policy.aiEnabled,
  limits: e.policy.limits,
})
async function save() {
  const e = editing.value
  if (e.id && e.users && !(await appConfirm(`Lưu gói "${e.name}"? ${e.users} tài khoản đang dùng gói sẽ nhận giá, số dự án và giới hạn AI mới.`, { confirmLabel: 'Lưu' }))) return
  saving.value = true
  try {
    if (e.id) {
      const { data } = await axiosClient.put(`/api/admin/plans/${e.id}`, bodyOf(e))
      toast.success(data.data.usersUpdated ? `Đã lưu gói, cập nhật ${data.data.usersUpdated} tài khoản` : 'Đã lưu gói')
    } else {
      await axiosClient.post('/api/admin/plans', bodyOf(e))
      toast.success('Đã tạo gói')
    }
    startNew()
    await load()
  } catch (err) {
    toast.error(apiError(err, 'Không lưu được gói'))
  } finally {
    saving.value = false
  }
}
async function remove(p) {
  const msg = p.users
    ? `Xoá gói "${p.name}"? ${p.users} tài khoản đang dùng gói giữ nguyên giá và giới hạn hiện tại, chuyển sang Tuỳ chỉnh.`
    : `Xoá gói "${p.name}"?`
  if (!(await appConfirm(msg, { danger: true, confirmLabel: 'Xoá' }))) return
  try {
    await axiosClient.delete(`/api/admin/plans/${p.id}`)
    toast.success('Đã xoá gói')
    if (editing.value?.id === p.id) startNew()
    await load()
  } catch (err) {
    toast.error(apiError(err, 'Không xoá được gói'))
  }
}

// Giá gợi ý cho cấu hình đang sửa (cùng công thức với bảng tính giá).
const quote = ref(null)
let quoteSeq = 0
async function fetchQuote(cfg) {
  const seq = ++quoteSeq
  try {
    const { data } = await axiosClient.post('/api/admin/plans/quote', cfg)
    if (seq === quoteSeq) quote.value = data.data
  } catch {
    if (seq === quoteSeq) quote.value = null
  }
}
let quoteTimer = null
watch(
  () => editing.value && JSON.stringify(bodyOf(editing.value)),
  (v) => {
    clearTimeout(quoteTimer)
    if (!v) return (quote.value = null)
    quoteTimer = setTimeout(() => fetchQuote(bodyOf(editing.value)), 250)
  },
  { immediate: true },
)

// ---- bảng tính giá ----
const priceForm = ref({})
const priceBusy = ref(false)
const PRICE_FIELDS = [
  { key: 'baseFee', label: 'Phí nền / tháng', hint: 'Mọi tài khoản đều trả' },
  { key: 'pricePerProject', label: 'Giá mỗi dự án', hint: 'Nhân với số dự án tối đa' },
  { key: 'unlimitedProjectsPrice', label: 'Dự án không giới hạn', hint: 'Thay cho phần theo số dự án' },
  { key: 'aiMarkup', label: 'Hệ số AI', hint: 'Trần chi phí AI/tháng (USD) × tỷ giá × hệ số', step: '0.1', plain: true },
  { key: 'aiUnlimitedPrice', label: 'AI không đặt trần chi phí', hint: 'Khi gói không có trần chi phí AI/tháng' },
]
const priceDirty = computed(() => pricing.value && PRICE_FIELDS.some((f) => Number(priceForm.value[f.key]) !== pricing.value[f.key]))
async function savePricing() {
  priceBusy.value = true
  try {
    const body = Object.fromEntries(PRICE_FIELDS.map((f) => [f.key, Number(priceForm.value[f.key])]))
    const { data } = await axiosClient.put('/api/admin/pricing', body)
    pricing.value = data.data
    priceForm.value = { ...data.data }
    toast.success('Đã lưu bảng tính giá')
    calc()
  } catch (e) {
    toast.error(apiError(e, 'Không lưu được bảng tính giá'))
  } finally {
    priceBusy.value = false
  }
}

// Máy tính giá nhanh
const calcForm = ref({ maxProjects: 5, unlimited: false, aiEnabled: true, costCap: 10 })
const calcResult = ref(null)
async function calc() {
  const c = calcForm.value
  try {
    const { data } = await axiosClient.post('/api/admin/plans/quote', {
      maxProjects: c.unlimited ? null : Number(c.maxProjects || 0),
      aiEnabled: c.aiEnabled,
      limits: { day: {}, week: {}, month: c.costCap === '' || c.costCap === null ? {} : { cost_usd: Number(c.costCap) } },
    })
    calcResult.value = data.data
  } catch (e) {
    calcResult.value = null
    toast.error(apiError(e, 'Không tính được giá'))
  }
}
watch(calcForm, calc, { deep: true })
onMounted(calc)
</script>

<template>
  <header class="ad-page-head">
    <div>
      <h1>Gói tài khoản</h1>
      <p>Gói quy định giá tháng, số dự án tối đa và giới hạn AI. Gán gói khi cấp tài khoản hoặc ở trang chi tiết người dùng; sửa riêng một tài khoản thì tài khoản đó thành Tuỳ chỉnh.</p>
    </div>
  </header>

  <p v-if="failure" class="wk-card wk-alert">{{ failure }}</p>

  <form class="ad-panel" @submit.prevent="save">
    <h2>{{ editing.id ? `Sửa gói ${editing.name}` : 'Tạo gói mới' }}</h2>
    <div class="ad-form">
      <label>Tên gói<input v-model="editing.name" type="text" maxlength="60" required /></label>
      <label>Mô tả<input v-model="editing.description" type="text" maxlength="200" placeholder="Ví dụ: Nhóm nhỏ, dùng AI thường xuyên" /></label>
      <label>Giá / tháng ({{ pricing?.currency ?? 'VND' }})
        <input v-model="editing.monthlyPrice" type="number" min="0" step="any" required />
        <small v-if="quote" class="wk-muted">
          Giá gợi ý theo bảng tính: <strong>{{ money(quote.total) }}</strong>
          <button class="pl-link" type="button" @click="editing.monthlyPrice = quote.total">Dùng giá này</button>
        </small>
      </label>
      <label>Số dự án tối đa
        <input v-model="editing.maxProjects" type="number" min="0" max="1000" step="1" placeholder="Để trống: không giới hạn" />
      </label>
    </div>
    <AiPolicyEditor v-model="editing.policy" plan compact />
    <div class="wk-row">
      <button class="wk-btn" type="submit" :disabled="saving">{{ saving ? 'Đang lưu…' : editing.id ? 'Lưu gói' : 'Tạo gói' }}</button>
      <button class="wk-btn wk-btn-secondary" type="button" @click="startNew">{{ editing.id ? 'Huỷ sửa' : 'Làm lại' }}</button>
      <span v-if="editing.id && editing.users" class="wk-small wk-muted">{{ editing.users }} tài khoản đang dùng gói này sẽ được cập nhật.</span>
    </div>
  </form>

  <p v-if="plans === null" class="wk-muted">Đang tải…</p>
  <div v-else class="pl-grid">
    <article v-for="p in plans" :key="p.id" class="ad-panel pl-card" :class="{ on: editing?.id === p.id }">
      <header>
        <div>
          <h2>{{ p.name }}</h2>
          <small class="wk-muted">{{ p.description || '—' }}</small>
        </div>
        <span class="ad-pill" :title="`${p.users} tài khoản đang dùng gói`">{{ p.users }} tài khoản</span>
      </header>
      <p class="pl-price">{{ money(p.monthlyPrice) }}<small> / tháng</small></p>
      <ul class="pl-feats">
        <li><span class="material-symbols-outlined">folder</span>{{ p.maxProjects === null ? 'Không giới hạn dự án' : `Tối đa ${p.maxProjects} dự án` }}</li>
        <li v-if="!p.aiEnabled"><span class="material-symbols-outlined">block</span>Không dùng AI</li>
        <template v-else>
          <li v-if="!limitText(p).length"><span class="material-symbols-outlined">smart_toy</span>AI không giới hạn</li>
          <li v-for="t in limitText(p)" :key="t"><span class="material-symbols-outlined">smart_toy</span>{{ t }}</li>
        </template>
      </ul>
      <footer class="wk-row">
        <button class="wk-btn wk-btn-small wk-btn-secondary" type="button" @click="startEdit(p)">Sửa</button>
        <button class="wk-btn wk-btn-small wk-btn-secondary pl-danger" type="button" @click="remove(p)">Xoá</button>
      </footer>
    </article>
  </div>

  <div class="ad-grid-2">
    <form class="ad-panel" @submit.prevent="savePricing">
      <h2>Bảng tính giá</h2>
      <p class="wk-small wk-muted" style="margin-top: 0">
        Giá gợi ý = phí nền + phần dự án + phần AI. Tỷ giá USD: {{ fmtNumber(pricing?.usdRate ?? 0) }} (đổi ở Tổng quan → Tài chính).
      </p>
      <div class="ad-form">
        <label v-for="f in PRICE_FIELDS" :key="f.key">
          {{ f.label }}<template v-if="!f.plain"> ({{ pricing?.currency ?? 'VND' }})</template>
          <input v-model="priceForm[f.key]" type="number" min="0" :step="f.step ?? 'any'" required />
          <small class="wk-muted">{{ f.hint }}</small>
        </label>
      </div>
      <div class="wk-row">
        <button class="wk-btn" type="submit" :disabled="priceBusy || !priceDirty">Lưu bảng tính giá</button>
      </div>
    </form>

    <section class="ad-panel">
      <h2>Máy tính giá</h2>
      <div class="ad-form">
        <label>Số dự án tối đa
          <input v-model="calcForm.maxProjects" type="number" min="0" max="1000" step="1" :disabled="calcForm.unlimited" />
        </label>
        <label>Trần chi phí AI / tháng (USD)
          <input v-model="calcForm.costCap" type="number" min="0" step="any" :disabled="!calcForm.aiEnabled" placeholder="Để trống: không đặt trần" />
        </label>
      </div>
      <div class="wk-row">
        <label class="wk-check"><input v-model="calcForm.unlimited" type="checkbox" /> Không giới hạn dự án</label>
        <label class="wk-check"><input v-model="calcForm.aiEnabled" type="checkbox" /> Cho dùng AI</label>
      </div>
      <table v-if="calcResult" class="ad-table pl-quote">
        <tbody>
          <tr v-for="l in calcResult.lines" :key="l.label"><td>{{ l.label }}</td><td class="num">{{ money(l.amount) }}</td></tr>
          <tr class="total"><td>Giá gợi ý / tháng</td><td class="num">{{ money(calcResult.total) }}</td></tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

<style scoped>
.pl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 14px; margin-bottom: 16px; }
.pl-card { display: flex; flex-direction: column; gap: 10px; margin: 0; }
.pl-card.on { outline: 2px solid var(--accent); }
.pl-card header { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.pl-card h2 { margin: 0 0 2px; }
.pl-price { margin: 0; font-size: 22px; font-weight: 700; color: var(--text); }
.pl-price small { font-size: 13px; font-weight: 400; color: var(--muted); }
.pl-feats { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; font-size: 13px; flex: 1; }
.pl-feats li { display: flex; align-items: center; gap: 6px; }
.pl-feats .material-symbols-outlined { font-size: 16px; color: var(--muted); }
.pl-danger { color: var(--danger); }
.pl-link { border: 0; background: none; padding: 0 0 0 6px; color: var(--accent); cursor: pointer; font: inherit; text-decoration: underline; }
.pl-quote { margin-top: 12px; }
.pl-quote .total td { font-weight: 700; border-top: 2px solid var(--border); }
</style>
