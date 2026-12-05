// Markdown → DOCX thật (WordprocessingML) cho "Xuất SRS" và xuất đặc tả use case.
// Hỗ trợ: tiêu đề 1–4, đoạn văn, đậm/nghiêng/mã, danh sách (lồng), bảng, khối mã, trích dẫn, đường kẻ.
import { marked } from 'marked'
import { zipStore } from './zip.js'

// eslint-disable-next-line no-control-regex
const BAD_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g
const esc = (s) =>
  String(s ?? '')
    .replace(BAD_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
const unent = (s) =>
  String(s ?? '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')

function run(text, f = {}) {
  if (!text) return ''
  // thứ tự phần tử trong rPr theo lược đồ OOXML: rStyle trước, rồi b, i, strike, color, u
  const props = [f.code && '<w:rStyle w:val="CodeChar"/>', f.b && '<w:b/>', f.i && '<w:i/>', f.strike && '<w:strike/>', f.link && '<w:color w:val="1F4E9A"/><w:u w:val="single"/>']
    .filter(Boolean)
    .join('')
  const lines = String(text).split('\n')
  return lines
    .map((l, i) => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${esc(l)}</w:t></w:r>`)
    .join('')
}

function inline(tokens = [], f = {}) {
  let out = ''
  for (const t of tokens) {
    switch (t.type) {
      case 'strong':
        out += inline(t.tokens, { ...f, b: true })
        break
      case 'em':
        out += inline(t.tokens, { ...f, i: true })
        break
      case 'del':
        out += inline(t.tokens, { ...f, strike: true })
        break
      case 'codespan':
        out += run(unent(t.text), { ...f, code: true })
        break
      case 'br':
        out += '<w:r><w:br/></w:r>'
        break
      case 'link':
        out += inline(t.tokens, { ...f, link: true })
        if (t.href && !/^#/.test(t.href) && t.text !== t.href) out += run(` (${t.href})`, f)
        break
      case 'image':
        out += run(`[Hình: ${t.text || t.href}]`, { ...f, i: true })
        break
      default:
        out += t.tokens ? inline(t.tokens, f) : run(unent(t.text ?? t.raw ?? ''), f)
    }
  }
  return out
}

const para = (content, { style, indent, keepNext, align } = {}) => {
  const pPr = [
    style && `<w:pStyle w:val="${style}"/>`,
    keepNext && '<w:keepNext/>',
    indent && `<w:ind w:left="${indent}" w:hanging="${Math.min(indent, 280)}"/>`,
    align && `<w:jc w:val="${align}"/>`,
  ]
    .filter(Boolean)
    .join('')
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${content}</w:p>`
}

function list(t, level) {
  let out = ''
  let n = Number(t.start) || 1
  for (const item of t.items) {
    const bullet = t.ordered ? `${n++}.\t` : '•\t'
    let first = true
    for (const b of item.tokens) {
      if (b.type === 'list') {
        out += list(b, level + 1)
        continue
      }
      const body = b.type === 'text' || b.type === 'paragraph' ? inline(b.tokens ?? [{ type: 'text', text: b.text }]) : blocks([b], level + 1)
      if (b.type === 'text' || b.type === 'paragraph') {
        out += para((first ? run(bullet) : '') + body, { style: 'ListParagraph', indent: 360 * (level + 1) })
      } else out += body
      first = false
    }
  }
  return out
}

function table(t) {
  const cols = t.header.length || 1
  const w = Math.floor(9000 / cols)
  const cell = (c, head) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${head ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEFF2"/>' : ''}</w:tcPr>${para(inline(c.tokens, head ? { b: true } : {}), { style: 'TableText' })}</w:tc>`
  const row = (cells, head) => `<w:tr>${head ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map((c) => cell(c, head)).join('')}</w:tr>`
  const border = (s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="BFC5CE"/>`
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders>` +
    `<w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    row(t.header, true) +
    t.rows.map((r) => row(r, false)).join('') +
    '</w:tbl>' +
    para('')
  )
}

function blocks(tokens, level = 0) {
  let out = ''
  for (const t of tokens) {
    switch (t.type) {
      case 'heading':
        out += para(inline(t.tokens), { style: `Heading${Math.min(t.depth, 4)}`, keepNext: true })
        break
      case 'paragraph':
      case 'text':
        out += para(inline(t.tokens ?? [{ type: 'text', text: t.text }]))
        break
      case 'list':
        out += list(t, level)
        break
      case 'table':
        out += table(t)
        break
      case 'code':
        out +=
          t.lang === 'mermaid'
            ? para(run('(Sơ đồ — xem trong SmartSpec)', { i: true }))
            : para(run(t.text), { style: 'CodeBlock' })
        break
      case 'blockquote':
        for (const b of t.tokens) {
          out += b.type === 'paragraph' || b.type === 'text' ? para(inline(b.tokens ?? [{ type: 'text', text: b.text }]), { style: 'Quote' }) : blocks([b], level)
        }
        break
      case 'hr':
        out += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFC5CE"/></w:pBdr></w:pPr></w:p>'
        break
      case 'html':
        out += para(run(t.text))
        break
      default:
        break
    }
  }
  return out
}

const FONT = '<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/>'
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr>${FONT}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="vi-VN"/></w:rPr></w:rPrDefault>
<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:pageBreakBefore/><w:spacing w:before="240" w:after="160"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:color w:val="1F2A37"/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:color w:val="1F2A37"/><w:sz w:val="30"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="220" w:after="80"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:tabs><w:tab w:val="left" w:pos="360"/></w:tabs></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="19"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="360"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="BFC5CE"/></w:pBdr></w:pPr><w:rPr><w:color w:val="555F6D"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:basedOn w:val="Normal"/><w:pPr><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/><w:spacing w:after="160" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="CodeChar"><w:name w:val="Code Char"/><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/></w:rPr></w:style>
</w:styles>`

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`
const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`
const DOC_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
const core = (title) => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${esc(title)}</dc:title><dc:creator>SmartSpec</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created>
</cp:coreProperties>`

/** Nội dung word/document.xml (tách riêng để test). Tiêu đề cấp 1 đầu tiên không ngắt trang. */
export function markdownToDocumentXml(markdown, { title, subtitle } = {}) {
  let body = ''
  if (title) body += para(run(title), { style: 'Title' })
  if (subtitle) body += para(run(subtitle, { i: true }))
  let inner = blocks(marked.lexer(String(markdown ?? '')))
  if (!title) inner = inner.replace('<w:pStyle w:val="Heading1"/><w:keepNext/>', '<w:pStyle w:val="Heading1"/><w:keepNext/><w:pageBreakBefore w:val="0"/>')
  body += inner
  return wrapBody(body)
}

const wrapBody = (body) =>
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
  `<w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`

function packageDocx(documentXml, title) {
  const bytes = zipStore([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: RELS },
    { name: 'word/_rels/document.xml.rels', data: DOC_RELS },
    { name: 'word/styles.xml', data: STYLES },
    { name: 'word/document.xml', data: documentXml },
    { name: 'docProps/core.xml', data: core(title || 'SmartSpec') },
  ])
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}

/** Markdown → Blob .docx */
export const markdownToDocx = (markdown, opts = {}) => packageDocx(markdownToDocumentXml(markdown, opts), opts.title)

/** Văn bản thuần (mỗi dòng một đoạn) → Blob .docx */
export const textToDocx = (text, title) =>
  packageDocx(wrapBody(String(text ?? '').split(/\r?\n/).map((l) => para(run(l))).join('')), title)

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
