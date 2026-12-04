<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'

/**
 * Hiển thị Markdown (tài liệu, biên bản họp). HTML sinh ra luôn qua DOMPurify nên nội dung không chèn được mã.
 * Khối ```mermaid được vẽ thành sơ đồ sau khi hiển thị (mermaid tải khi cần, securityLevel "strict"); vẽ lỗi thì để
 * nguyên mã nguồn. Sơ đồ SmartSpec sinh ra đến theo đường này.
 */
const props = defineProps({ source: { type: String, default: '' } })
const root = ref(null)
const html = computed(() => DOMPurify.sanitize(marked.parse(props.source ?? '', { gfm: true, breaks: false })))

let counter = 0
async function drawDiagrams() {
  await nextTick()
  const blocks = root.value?.querySelectorAll('pre > code.language-mermaid') ?? []
  if (!blocks.length) return
  let mermaid
  try {
    mermaid = (await import('mermaid')).default
    const dark = document.documentElement.dataset.theme === 'dark' // theo lựa chọn nền của app
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral' })
  } catch {
    return
  }
  for (const code of blocks) {
    const pre = code.parentElement
    try {
      const { svg } = await mermaid.render(`wk-mmd-${Date.now()}-${++counter}`, code.textContent)
      const box = document.createElement('div')
      box.className = 'wk-mermaid'
      box.setAttribute('role', 'img')
      box.setAttribute('aria-label', 'Sơ đồ')
      box.innerHTML = DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['foreignObject'] })
      pre.replaceWith(box)
    } catch {
      // để nguyên mã nguồn
    }
  }
}
onMounted(drawDiagrams)
watch(html, drawDiagrams)
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- đã làm sạch bằng DOMPurify -->
  <div ref="root" class="wk-md" v-html="html" />
</template>
