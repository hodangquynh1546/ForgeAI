<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import axiosClient from '@/utils/axiosClient'
import { openSupport } from '@/composables/useSupport'

/**
 * Trang Trợ giúp (/help): toàn bộ bài hướng dẫn sử dụng, cùng nguồn với bot hỗ trợ (backend features/support/domain/helpArticles.ts).
 * Tìm không dấu; ?a=<id> mở sẵn một bài. Bài thuộc một tab dự án thì nút "Mở" dẫn tới dự án mở gần nhất.
 */
const route = useRoute()
const router = useRouter()
const articles = ref([])
const failed = ref(false)
const q = ref('')
const open = ref(new Set(route.query.a ? [String(route.query.a)] : []))

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()
const filtered = computed(() => {
  const words = fold(q.value).split(/\s+/).filter(Boolean)
  if (!words.length) return articles.value
  return articles.value.filter((a) => {
    const hay = fold(`${a.title} ${a.keywords.join(' ')} ${a.body} ${a.group}`)
    return words.every((w) => hay.includes(w))
  })
})
const groups = computed(() => {
  const out = new Map()
  for (const a of filtered.value) out.set(a.group, [...(out.get(a.group) ?? []), a])
  return [...out.entries()]
})

const lastProject = () => localStorage.getItem('forge.lastProject') || ''
function target(a) {
  if (a.to) return a.to
  const pid = lastProject()
  return pid ? `/project/${pid}/${a.tab}` : null
}
function toggle(id) {
  const s = new Set(open.value)
  s.has(id) ? s.delete(id) : s.add(id)
  open.value = s
}
const lines = (body) => body.split('\n').map((l) => l.replace(/^\s*-\s+/, ''))

onMounted(async () => {
  try {
    const { data } = await axiosClient.get('/api/support/help')
    articles.value = data.data
  } catch {
    failed.value = true
  }
})
</script>

<template>
  <div class="hc">
    <button class="hc-back" type="button" @click="router.push('/dashboard')">
      <span class="material-symbols-outlined">arrow_back</span> Danh sách dự án
    </button>
    <header class="hc-hero">
      <span class="hc-hero-icon material-symbols-outlined" aria-hidden="true">help</span>
      <div>
        <h1>Trợ giúp</h1>
        <p>Hướng dẫn từng chức năng của ForgeAI. Không thấy câu trả lời? Hỏi trợ lý hướng dẫn hoặc nhắn trực tiếp cho quản trị viên.</p>
        <div class="hc-actions">
          <button class="hc-btn" type="button" @click="openSupport('bot')"><span class="material-symbols-outlined">smart_toy</span> Hỏi trợ lý</button>
          <button class="hc-btn ghost" type="button" @click="openSupport('admin')"><span class="material-symbols-outlined">support_agent</span> Nhắn admin</button>
        </div>
      </div>
    </header>

    <label class="hc-search">
      <span class="material-symbols-outlined" aria-hidden="true">search</span>
      <input v-model="q" type="search" placeholder="Tìm hướng dẫn: tạo dự án, mời thành viên, xuất SQL…" aria-label="Tìm hướng dẫn" />
    </label>

    <p v-if="failed" class="hc-muted">Không tải được hướng dẫn. Thử tải lại trang.</p>
    <p v-else-if="articles.length && !filtered.length" class="hc-muted">
      Không có hướng dẫn khớp "{{ q }}".
      <button type="button" class="hc-link" @click="openSupport('bot')">Hỏi trợ lý</button>
    </p>

    <section v-for="[group, list] in groups" :key="group" class="hc-group">
      <h2>{{ group }}</h2>
      <article v-for="a in list" :id="`help-${a.id}`" :key="a.id" class="hc-card" :class="{ open: open.has(a.id) || q }">
        <button type="button" class="hc-card-head" :aria-expanded="open.has(a.id) || !!q" @click="toggle(a.id)">
          <span>{{ a.title }}</span>
          <span class="material-symbols-outlined" aria-hidden="true">expand_more</span>
        </button>
        <div v-if="open.has(a.id) || q" class="hc-card-body">
          <ul>
            <li v-for="(l, i) in lines(a.body)" :key="i">{{ l }}</li>
          </ul>
          <button v-if="target(a)" type="button" class="hc-link" @click="router.push(target(a))">
            <span class="material-symbols-outlined">open_in_new</span> Mở {{ a.tab ? 'trong dự án gần nhất' : 'trang này' }}
          </button>
        </div>
      </article>
    </section>
  </div>
</template>

<style scoped>
.hc { max-width: 880px; margin: 0 auto; padding: 24px 20px 80px; color: var(--text); }
.hc-back { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; padding: 6px 12px; font: inherit; font-size: 13px; cursor: pointer; }
.hc-hero { display: flex; gap: 16px; align-items: flex-start; margin: 22px 0 18px; }
.hc-hero-icon { font-size: 30px; padding: 10px; border-radius: 14px; background: var(--sunken); }
.hc-hero h1 { margin: 0 0 6px; font-size: 26px; }
.hc-hero p { margin: 0; color: var(--muted); line-height: 1.5; }
.hc-actions { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
.hc-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--ink); background: var(--ink); color: var(--ink-text); border-radius: 999px; padding: 7px 14px; font: inherit; font-size: 13px; cursor: pointer; }
.hc-btn.ghost { background: var(--surface); color: var(--text); border-color: var(--border); }
.hc-btn .material-symbols-outlined { font-size: 18px; }
.hc-search { display: flex; align-items: center; gap: 8px; border: 1px solid var(--border); background: var(--surface); border-radius: 12px; padding: 10px 12px; margin-bottom: 18px; }
.hc-search input { flex: 1; border: 0; background: none; color: var(--text); font: inherit; outline: none; }
.hc-search .material-symbols-outlined { color: var(--muted); }
.hc-group h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); margin: 22px 0 8px; }
.hc-card { border: 1px solid var(--border); border-radius: 12px; background: var(--surface); margin-bottom: 8px; overflow: hidden; }
.hc-card.open { border-color: var(--border-strong); }
.hc-card-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 12px; border: 0; background: none; color: inherit; font: inherit; font-weight: 600; font-size: 14.5px; padding: 12px 14px; text-align: left; cursor: pointer; }
.hc-card-head:hover { background: var(--sunken); }
.hc-card-head .material-symbols-outlined { color: var(--muted); transition: transform 0.15s; }
.hc-card.open .hc-card-head .material-symbols-outlined { transform: rotate(180deg); }
.hc-card-body { padding: 0 14px 12px; }
.hc-card-body ul { margin: 0 0 8px; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; line-height: 1.55; font-size: 14px; }
.hc-link { display: inline-flex; align-items: center; gap: 4px; border: 0; background: none; color: var(--accent); font: inherit; font-size: 13px; cursor: pointer; padding: 0; text-decoration: underline; }
.hc-link .material-symbols-outlined { font-size: 16px; }
.hc-muted { color: var(--muted); }
</style>
