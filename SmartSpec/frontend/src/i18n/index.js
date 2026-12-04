import { prefs, onLanguageChange } from '@/utils/preferences'

/**
 * Dịch giao diện tại chỗ (vi → en/ja) bằng cách theo dõi DOM: mã nguồn vẫn viết tiếng Việt, bộ dịch thay chữ hiển thị
 * (nút, nhãn, tiêu đề, placeholder, title, aria-label, toast, hộp thoại) theo từ điển `en.json`/`ja.json`
 * (khoá = chuỗi tiếng Việt đã chuẩn hoá khoảng trắng; `{0}`, `{1}`… là phần thay đổi theo dữ liệu).
 * KHÔNG dịch nội dung người dùng: ô nhập, vùng soạn thảo, mã, sơ đồ (svg) và mọi thứ trong `[data-no-i18n]`.
 * Từ điển sinh từ `scripts/i18n-extract.mjs`; chuỗi chưa có bản dịch thì giữ tiếng Việt.
 */
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt']
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'CODE', 'PRE', 'svg', 'SVG', 'NOSCRIPT'])
const SKIP_SEL = '[data-no-i18n], [contenteditable=""], [contenteditable="true"], .cm-editor, .CodeMirror, .wk-markdown, .markdown-body, svg'
const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i

const loaders = { en: () => import('./en.json'), ja: () => import('./ja.json') }
let lang = 'vi'
let dict = null // Map vi → đích
let patterns = [] // { re, out, hint }
const origText = new WeakMap() // Text → chuỗi gốc tiếng Việt
const lastText = new WeakMap() // Text → chuỗi bộ dịch đã ghi (để bỏ qua mutation của chính mình)
const origAttr = new WeakMap() // Element → { attr: gốc }
let observer = null
let applying = false

const NUMERIC = /^[\d\s.,:%+−\-/]+$/
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
function compile(data) {
  dict = new Map()
  patterns = []
  for (const [k, v] of Object.entries(data.default ?? data)) {
    if (!v) continue
    if (/\{\d+\}/.test(k)) {
      const order = []
      const src = k.split(/(\{\d+\})/).map((p) => {
        const m = p.match(/^\{(\d+)\}$/)
        if (m) { order.push(Number(m[1])); return '(.+?)' }
        return esc(p)
      }).join('')
      // gợi ý: đoạn tĩnh dài nhất, kiểm tra includes() trước khi chạy regex
      const hint = k.split(/\{\d+\}/).sort((a, b) => b.length - a.length)[0].trim()
      if (hint.length < 2) continue
      // đoạn tĩnh ngắn ("{0} giờ", "{0} mục"): chỉ nhận khi phần thay đổi là số, tránh dịch nhầm chữ của người dùng
      const strict = hint.length < 6 && /^[\p{L}\s]+$/u.test(hint)
      patterns.push({ re: new RegExp(`^${src}$`), out: v, order, hint, strict })
    } else dict.set(k, v)
  }
  patterns.sort((a, b) => b.hint.length - a.hint.length)
}

/** Dịch một chuỗi tiếng Việt (giữ khoảng trắng đầu/cuối). Không có bản dịch thì trả nguyên văn. */
export function t(text) {
  if (lang === 'vi' || !dict || !text) return text
  const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0]
  const key = text.trim().replace(/\s+/g, ' ')
  const hit = dict.get(key)
  if (hit != null) return lead + hit + trail
  if (!VI.test(key)) return text // mẫu {0} chỉ dành cho câu tiếng Việt có dấu
  for (const p of patterns) {
    if (!key.includes(p.hint)) continue
    const m = key.match(p.re)
    if (!m) continue
    if (p.strict && m.slice(1).some((g) => !NUMERIC.test(g))) continue
    const vals = p.order.map((idx, i) => [idx, m[i + 1]])
    // giá trị động có thể chính là một chuỗi giao diện (nhãn trạng thái…)
    const out = p.out.replace(/\{(\d+)\}/g, (_, n) => {
      const v = vals.find(([idx]) => idx === Number(n))?.[1] ?? ''
      return dict.get(v) ?? v
    })
    return lead + out + trail
  }
  // chữ ghép với ngày/số trong cùng một dòng ("Cập nhật 04/12/2026", "12 công việc")
  const m = key.match(/^([\d\s.,:/%+−-]*?)\s*([^\d]+?)\s*([\d\s.,:/%+−-]*)$/)
  if (m && (m[1] || m[3])) {
    const hit2 = dict.get(m[2])
    if (hit2 != null) return lead + [m[1], hit2, m[3]].filter(Boolean).join(' ') + trail
  }
  return text
}

function skipped(el) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (SKIP_TAGS.has(e.tagName)) return true
    if (e.isContentEditable) return true
  }
  return !!el?.closest?.(SKIP_SEL)
}

function doText(node) {
  if (node.data === lastText.get(node)) return
  const parent = node.parentElement
  if (!parent || skipped(parent)) return
  // Vue (hoặc người dùng) vừa ghi chữ mới: đó là bản gốc tiếng Việt
  origText.set(node, node.data)
  const out = t(node.data)
  lastText.set(node, out)
  if (out !== node.data) node.data = out
}

function doAttrs(el) {
  if (skipped(el) && !(el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return
  if (el.closest?.('[data-no-i18n]')) return
  let saved = origAttr.get(el)
  for (const a of ATTRS) {
    const v = el.getAttribute?.(a)
    if (v == null) continue
    if (!saved) { saved = {}; origAttr.set(el, saved) }
    const last = saved[`_${a}`]
    if (v === last) continue
    saved[a] = v
    const out = t(v)
    saved[`_${a}`] = out
    if (out !== v) el.setAttribute(a, out)
  }
}

function walk(root) {
  if (root.nodeType === 3) return doText(root)
  if (root.nodeType !== 1) return
  if (root.hasAttribute && ATTRS.some((a) => root.hasAttribute(a))) doAttrs(root)
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.nodeType === 3) doText(n)
    else if (ATTRS.some((a) => n.hasAttribute(a))) doAttrs(n)
  }
}

/** Đổi ngôn ngữ: khôi phục chữ gốc rồi dịch lại toàn trang. */
function retranslate() {
  applying = true
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n = tw.currentNode; n; n = tw.nextNode()) {
    if (n.nodeType === 3) {
      const o = origText.get(n)
      if (o != null && n.data === lastText.get(n)) { lastText.delete(n); n.data = o }
    } else {
      const s = origAttr.get(n)
      if (s) for (const a of ATTRS) if (s[a] != null && n.getAttribute(a) === s[`_${a}`]) { n.setAttribute(a, s[a]); delete s[`_${a}`] }
    }
  }
  if (lang !== 'vi') walk(document.body)
  translateTitle()
  applying = false
}

let baseTitle = null
function translateTitle() {
  if (baseTitle == null) baseTitle = document.title
  document.title = t(baseTitle)
}

async function setLanguage(next) {
  if (next !== 'vi' && loaders[next]) compile(await loaders[next]())
  lang = loaders[next] ? next : 'vi'
  if (lang === 'vi') { dict = null; patterns = [] }
  retranslate()
}

export async function installI18n() {
  observer = new MutationObserver((list) => {
    if (applying || lang === 'vi') return
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target)
      else if (m.type === 'attributes') doAttrs(m.target)
      else m.addedNodes.forEach((n) => walk(n))
    }
  })
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  onLanguageChange((l) => setLanguage(l))
  if (prefs.language !== 'vi') await setLanguage(prefs.language)
}

/** Ngôn ngữ hiện tại cho Intl (ngày giờ, số). */
export const currentLocale = () => ({ en: 'en-US', ja: 'ja-JP' })[lang] ?? 'vi-VN'
