<script setup>
/**
 * Phím tắt dùng chung toàn ứng dụng và bảng liệt kê phím tắt (bấm "?").
 *  - "?"            mở/đóng bảng này
 *  - "/"            đưa con trỏ vào ô tìm kiếm đầu tiên đang hiện trên trang
 *  - Alt/⌥ + 1…7    chuyển tab trong dự án (Use case … Nhật ký)
 * Không bắt phím khi đang gõ trong ô nhập, để không cản việc soạn thảo.
 */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const open = ref(false)
const MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = MAC ? '⌘' : 'Ctrl'
const ALT = MAC ? '⌥' : 'Alt'

const PROJECT_TABS = [
  ['editor', 'Use case'],
  ['testcases', 'Test case'],
  ['database', 'Cơ sở dữ liệu'],
  ['uml', 'UML'],
  ['work', 'Công việc'],
  ['ai-copilot', 'Trợ lý AI'],
  ['output', 'Nhật ký'],
]

const GROUPS = [
  {
    title: 'Chung',
    keys: [
      [[MOD, 'K'], 'Bảng lệnh nhanh: tìm dự án, trang, use case, test case'],
      [['?'], 'Mở hoặc đóng bảng phím tắt này'],
      [['/'], 'Đưa con trỏ vào ô tìm kiếm của trang'],
      [['Esc'], 'Đóng hộp thoại đang mở'],
    ],
  },
  {
    title: 'Trong dự án',
    keys: PROJECT_TABS.map(([, label], i) => [[ALT, String(i + 1)], `Chuyển sang tab ${label}`]),
  },
  {
    title: 'Chi tiết use case',
    keys: [[['←', '→'], 'Xem use case trước / sau']],
  },
  {
    title: 'Sơ đồ cơ sở dữ liệu',
    keys: [
      [[MOD, 'Z'], 'Hoàn tác'],
      [[MOD, 'Y'], 'Làm lại'],
      [[MOD, 'F'], 'Tìm bảng'],
      [['Enter'], 'Trong ô tìm bảng: cuộn tới bảng đầu tiên khớp'],
      [['F11'], 'Toàn màn hình'],
    ],
  },
]

const typing = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
const visible = (el) => {
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
}
function focusSearch() {
  const cands = document.querySelectorAll('input[type="search"], input[placeholder^="Tìm"], input[aria-label^="Tìm"]')
  const el = [...cands].find((e) => visible(e) && !e.disabled && !e.closest('.cp-overlay'))
  if (!el) return false
  el.focus()
  el.select?.()
  return true
}

function onKey(e) {
  if (e.defaultPrevented || e.isComposing) return
  if (open.value && e.key === 'Escape') {
    open.value = false
    return
  }
  if (typing(e.target) || document.querySelector('[aria-modal="true"]:not(.sc-dialog)')) return
  if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    open.value = !open.value
    return
  }
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (focusSearch()) e.preventDefault()
    return
  }
  // Alt+số: dùng e.code vì trên macOS Option+1 cho ra ký tự "¡"
  const m = /^Digit([1-7])$/.exec(e.code)
  if (m && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && route.params.id && route.path.startsWith('/project/')) {
    e.preventDefault()
    const [sub] = PROJECT_TABS[Number(m[1]) - 1]
    const to = `/project/${route.params.id}/${sub}`
    if (!route.path.startsWith(to)) router.push(to)
  }
}
const toggle = () => (open.value = !open.value)
onMounted(() => {
  window.addEventListener('keydown', onKey)
  window.addEventListener('forge:shortcuts', toggle)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('forge:shortcuts', toggle)
})
watch(() => route.fullPath, () => (open.value = false))
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="sc-overlay" @mousedown.self="open = false">
      <div class="sc-dialog" role="dialog" aria-modal="true" aria-label="Phím tắt">
        <header class="sc-head">
          <h2>Phím tắt</h2>
          <button type="button" class="sc-close" aria-label="Đóng" @click="open = false">
            <span class="material-symbols-outlined">close</span>
          </button>
        </header>
        <div class="sc-body">
          <section v-for="g in GROUPS" :key="g.title" class="sc-group">
            <h3>{{ g.title }}</h3>
            <dl>
              <template v-for="([keys, desc], i) in g.keys" :key="i">
                <dt data-no-i18n>
                  <template v-for="(k, j) in keys" :key="j"><kbd>{{ k }}</kbd><span v-if="j < keys.length - 1" class="sc-plus">{{ keys.length === 2 && keys[0] === '←' ? '/' : '+' }}</span></template>
                </dt>
                <dd>{{ desc }}</dd>
              </template>
            </dl>
          </section>
        </div>
        <footer class="sc-foot">Phím tắt một ký tự (?, /, Alt+số) không chạy khi con trỏ đang ở trong ô nhập: bấm ra ngoài ô nhập trước.</footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.sc-overlay { position: fixed; inset: 0; z-index: 3000; background: rgba(0, 0, 0, 0.35); display: flex; justify-content: center; align-items: flex-start; padding-top: 10vh; }
.sc-dialog { width: min(720px, calc(100vw - 32px)); max-height: 78vh; display: flex; flex-direction: column; background: var(--surface); color: var(--text); border: 1px solid var(--border); border-radius: 14px; box-shadow: 0 24px 64px rgba(0, 0, 0, 0.25); overflow: hidden; }
.sc-head { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid var(--border); }
.sc-head h2 { margin: 0; font-size: 16px; font-weight: 650; }
.sc-close { display: inline-flex; border: 0; background: transparent; color: var(--muted); cursor: pointer; padding: 4px; border-radius: 6px; }
.sc-close:hover { background: var(--sunken); color: var(--text); }
.sc-body { padding: 8px 18px 14px; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 4px 28px; }
.sc-group h3 { margin: 12px 0 6px; font-size: 11.5px; font-weight: 600; color: var(--muted); text-transform: uppercase; letter-spacing: 0.03em; }
.sc-group dl { margin: 0; display: grid; grid-template-columns: max-content 1fr; gap: 6px 12px; align-items: center; }
.sc-group dt { white-space: nowrap; }
.sc-group dd { margin: 0; font-size: 13px; }
.sc-plus { margin: 0 2px; color: var(--muted); font-size: 11px; }
.sc-foot { padding: 8px 18px; border-top: 1px solid var(--border); font-size: 12px; color: var(--muted); }
kbd { display: inline-block; min-width: 20px; padding: 1px 6px; border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: 4px; font: 11.5px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; color: var(--text); background: var(--bg); text-align: center; }
</style>
