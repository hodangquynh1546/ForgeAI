// Codemod cho giao diện tối: chuyển màu viết cứng trong <style> của .vue, file .css của src và thuộc tính style="" trong
// template sang token của assets/theme.css (token có bậc riêng cho :root[data-theme='dark']). Chỉ đụng MÀU (không đổi bo
// góc/khoảng cách như apply-workhub-theme.mjs). Idempotent: giá trị đã là var(--…) giữ nguyên.
// Bỏ qua vùng vẽ sơ đồ/ERD (giữ nền trắng như tờ giấy để nét vẽ đen vẫn đọc được) và phần xuất/in tài liệu.
// usage: node scripts/apply-dark-theme.mjs [--dry]
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const DRY = process.argv.includes('--dry')
const SKIP = /(Renderer|Canvas|Erd|ERD|Diagram|diagram|uml\/|Plantuml|PlantUML|Mermaid|Export|Print|SpecDoc|\.cy\.)/
// Khung giao diện (hộp thoại, thanh công cụ, menu) nằm trong thư mục sơ đồ/xuất nhưng không phải tờ giấy vẽ: vẫn đổi.
const FORCE = /(ExportOptionsPanel|ExportProgressModal|DiagramControls|SortDropdown|ContextMenu|RelationshipManager)\.vue$/

const parse = (h) => {
  h = h.slice(1)
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
}
const isWhite = (v) => /^(white|#fff|#ffffff)$/i.test(v)

function mapHex(prop, hex) {
  const [r, g, b] = parse(hex)
  const lum = 0.299 * r + 0.587 * g + 0.114 * b
  const sat = Math.max(r, g, b) - Math.min(r, g, b)
  const isBg = /^background/.test(prop)
  const isBorder = /^(border|outline)/.test(prop)
  const isText = prop === 'color' || /^(fill|stroke|caret-color)$/.test(prop)
  if (!isBg && !isBorder && !isText) return null
  if (sat >= 40) {
    // màu có sắc: chỉ đổi các nền nhạt (badge/cảnh báo) vì nền tối cần bậc riêng; màu đậm giữ nguyên
    if (!isBg || lum < 200) return null
    const red = r > g + 20 && r > b + 20 && !(g > 200 && r > 240 && b < 200)
    const amber = r > 230 && g > 200 && b < 200
    const green = g > r + 10 && g >= b
    if (amber) return 'var(--warning-soft)'
    if (red) return 'var(--danger-soft)'
    if (green) return 'var(--success-soft)'
    return 'var(--ink-soft)'
  }
  if (isText) {
    if (isWhite(hex)) return null
    if (lum < 100) return 'var(--text)'
    return 'var(--muted)'
  }
  if (isBorder) {
    if (lum >= 215) return 'var(--border)'
    if (lum >= 150) return 'var(--border-strong)'
    return null
  }
  if (isWhite(hex)) return 'var(--surface)'
  if (lum >= 246) return 'var(--bg)'
  if (lum >= 228) return 'var(--sunken)'
  if (lum >= 200) return 'var(--border)'
  return null // nền đậm (nút, nhãn) giữ nguyên
}

const COLOR_PROPS = /^(background|background-color|color|fill|stroke|border|border-(top|right|bottom|left)|border-color|border-(top|right|bottom|left)-color|outline|outline-color|caret-color)$/

function mapDecl(prop, value, darkBg) {
  if (!COLOR_PROPS.test(prop)) return value
  let v = value.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, (hex) => {
    if (prop === 'color' && isWhite(hex)) return darkBg ? 'var(--ink-text)' : hex
    return mapHex(prop, hex) ?? hex
  })
  v = v.replace(/(^|[\s,(])(white|black)(?=$|[\s;,)!])/gi, (m, pre, word) => {
    const w = word.toLowerCase()
    if (/^background/.test(prop)) return pre + (w === 'white' ? 'var(--surface)' : word)
    if (prop === 'color') return pre + (w === 'black' ? 'var(--text)' : darkBg ? 'var(--ink-text)' : word)
    if (/^(border|outline)/.test(prop) && w === 'white') return pre + 'var(--surface)'
    return m
  })
  return v
}

// Nền đậm theo token (nút chính…): chữ trắng trên đó phải theo --ink-text (nền tối đảo màu nút).
const DARK_BG = /background(-color)?\s*:\s*[^;]*var\(--(ink|accent|text|primary-color|muted)\)/

function transformBody(body, inheritedDark = false) {
  const darkBg = inheritedDark || DARK_BG.test(body)
  return body.replace(/(^|[;\s{])([a-z-]+)(\s*:\s*)([^;{}]+)(;|$)/g, (m, pre, prop, colon, val, end) => {
    const nv = mapDecl(prop.trim(), val, darkBg)
    return nv === val ? m : `${pre}${prop}${colon}${nv}${end}`
  })
}

function transformCss(css) {
  // ::after/::before (dấu ✓ của checkbox…) lấy nền từ rule gốc cùng selector
  const darkSel = new Set()
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (DARK_BG.test(m[2])) darkSel.add(m[1].trim())
  return css.replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, body) => {
    if (/^\s*@(?!media)/.test(sel) || /keyframes|@page|print/.test(sel)) return all
    if (/\.(paper|uml|erd|canvas)|\.diagram(?!-section)/i.test(sel)) return all
    return `${sel}{${transformBody(body, darkSel.has(sel.trim().replace(/::?(after|before)$/, '')))}}`
  })
}

function processVue(src) {
  let out = src.replace(/(<style[^>]*>)([\s\S]*?)(<\/style>)/g, (m, open, css, close) => open + transformCss(css) + close)
  // style="…" tĩnh trong template (không đụng :style động)
  out = out.replace(/(\s)style="([^"]*)"/g, (m, sp, body) => `${sp}style="${transformBody(body)}"`)
  return out
}

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(vue|css)$/.test(f)) out.push(p)
  }
  return out
}

let changed = 0
const files = []
for (const file of walk('src')) {
  if ((SKIP.test(file) && !FORCE.test(file)) || /assets\/theme\.css$/.test(file)) continue
  const src = readFileSync(file, 'utf8')
  const out = file.endsWith('.css') ? transformCss(src) : processVue(src)
  if (out !== src) {
    changed++
    files.push(file)
    if (!DRY) writeFileSync(file, out)
  }
}
console.log(`${DRY ? 'would change' : 'changed'} ${changed} files`)
if (DRY) console.log(files.join('\n'))
