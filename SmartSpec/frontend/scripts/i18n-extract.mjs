// Gom chuỗi tiếng Việt hiển thị trên giao diện (template, thuộc tính, chuỗi trong script) để dịch sang en/ja.
// Kết quả: src/i18n/strings.json = [chuỗi gốc đã chuẩn hoá]; chuỗi có {{ }} / ${ } thành mẫu với {0}, {1}...
// usage: node scripts/i18n-extract.mjs   (chạy lại khi thêm chữ mới, rồi dịch phần còn thiếu trong en.json/ja.json)
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join } from 'node:path'

// chữ Việt không dấu hay gặp trên giao diện ("Doanh thu", "Task giao AI")
const VI_PLAIN = /\b(Doanh thu|giao AI|Story Points xong)\b/
const VI = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i
const SKIP_FILE = /(\.cy\.|\.spec\.|i18n\/)/
const norm = (s) => s.replace(/\s+/g, ' ').trim()
const out = new Set()

function addTemplated(s, open, close) {
  // thay biểu thức động bằng {0}, {1}...
  let i = 0
  const parts = []
  let rest = s
  for (;;) {
    const a = rest.indexOf(open)
    if (a < 0) { parts.push(rest); break }
    const b = rest.indexOf(close, a + open.length)
    if (b < 0) { parts.push(rest); break }
    parts.push(rest.slice(0, a), `{${i++}}`)
    rest = rest.slice(b + close.length)
  }
  add(parts.join(''))
}
function add(s) {
  s = norm(s)
  if (!s || !(VI.test(s) || VI_PLAIN.test(s))) return
  if (s.length > 400) return
  // mã HTML/JS lọt vào (phần xuất tài liệu, biểu thức lồng chuỗi)
  if (/<[a-z/!]|=>|`|''|\$\{|&#\d+;/i.test(s)) return
  if (/^[{}0-9\s.,:;·()/–-]*$/.test(s.replace(/\{\d+\}/g, ''))) return
  out.add(s)
}

function fromScript(code) {
  // '...' "..." `...` (không xử lý lồng nhau phức tạp; đủ cho chuỗi giao diện)
  const re = /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g
  for (const m of code.matchAll(re)) {
    const raw = m[1] ?? m[2] ?? m[3]
    if (!raw || !(VI.test(raw) || VI_PLAIN.test(raw))) continue
    const s = raw.replace(/\\n/g, ' ').replace(/\\(['"`])/g, '$1')
    if (m[3] != null && s.includes('${')) addTemplated(s, '${', '}')
    else add(s)
  }
}

function fromTemplate(tpl) {
  tpl = tpl.replace(/<!--[\s\S]*?-->/g, '')
  // chuỗi trong mọi biểu thức {{ }} (kể cả có => làm hỏng việc tách theo thẻ)
  for (const e of tpl.matchAll(/\{\{([\s\S]*?)\}\}/g)) fromScript(e[1])
  tpl = tpl.replace(/=>/g, '⇒').replace(/ > /g, ' ⟩ ').replace(/ < /g, ' ⟨ ')
  // chữ giữa các thẻ
  for (const m of tpl.matchAll(/>([^<>]+)</g)) {
    const t = m[1]
    if (!VI.test(t) && !VI_PLAIN.test(t)) continue
    if (t.includes('{{')) {
      addTemplated(t, '{{', '}}')
      // chuỗi trong biểu thức {{ a ? 'x' : 'y' }}
      for (const e of t.matchAll(/\{\{([\s\S]*?)\}\}/g)) fromScript(e[1])
    } else add(t)
  }
  // thuộc tính tĩnh
  for (const m of tpl.matchAll(/\s([a-zA-Z-]+)="([^"]*)"/g)) {
    const [, name, val] = m
    if (!VI.test(val) && !VI_PLAIN.test(val)) continue
    if (/^(v-|:|@)/.test(name)) continue
    add(val)
  }
  // thuộc tính động / sự kiện: chuỗi bên trong biểu thức
  for (const m of tpl.matchAll(/\s(?::|v-bind:|@|v-[a-z]+)[a-zA-Z.:-]*="([^"]*)"/g)) fromScript(m[1])
}

function walk(dir, acc = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, acc)
    else if (/\.(vue|js)$/.test(f) && !SKIP_FILE.test(p)) acc.push(p)
  }
  return acc
}

for (const file of walk('src')) {
  const src = readFileSync(file, 'utf8')
  if (file.endsWith('.vue')) {
    const tpl = src.match(/<template>([\s\S]*)<\/template>/)?.[1] ?? ''
    fromTemplate(tpl)
    for (const m of src.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) fromScript(m[1].replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''))
  } else {
    fromScript(src.replace(/^\s*\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, ''))
  }
}
const list = [...out].sort()
writeFileSync('src/i18n/strings.json', JSON.stringify(list, null, 0).replace(/","/g, '",\n"'))
let missing = { en: 0, ja: 0 }
for (const l of ['en', 'ja']) {
  const f = `src/i18n/${l}.json`
  const d = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}
  missing[l] = list.filter((s) => !(s in d)).length
}
console.log(`${list.length} chuỗi; thiếu en: ${missing.en}, ja: ${missing.ja}; ${list.reduce((n, s) => n + s.length, 0)} ký tự`)
