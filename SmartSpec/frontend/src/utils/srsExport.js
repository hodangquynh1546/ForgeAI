// "Xuất SRS": tài liệu đầy đủ của một phiên bản (use case + thiết kế CSDL + kiểm thử) do máy chủ dựng
// (GET /api/usecaseManagement/versions/:versionId/srs → Markdown), tải về dạng DOCX hoặc PDF.
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import axiosClient from './axiosClient'
import { markdownToDocx, downloadBlob } from './docx.js'

export const fetchSrs = (versionId) =>
  axiosClient.get(`/api/usecaseManagement/versions/${versionId}/srs`).then((r) => r.data?.data)

const PRINT_CSS = `
  @page { size: A4; margin: 18mm 16mm; }
  body { font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #1f2a37; }
  h1 { font-size: 18pt; margin: 0 0 8pt; break-before: page; }
  h1:first-of-type { break-before: auto; }
  h2 { font-size: 14pt; margin: 18pt 0 6pt; border-bottom: 1px solid #d5dae1; padding-bottom: 3pt; }
  h3 { font-size: 12pt; margin: 14pt 0 4pt; break-after: avoid; }
  h2, h3 { break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  table { border-collapse: collapse; width: 100%; margin: 6pt 0 12pt; font-size: 9pt; }
  th, td { border: 1px solid #bfc5ce; padding: 3pt 5pt; text-align: left; vertical-align: top; }
  th { background: #edeff2; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  pre { background: #f3f4f6; padding: 6pt 8pt; white-space: pre-wrap; font-size: 8.5pt; }
  code { font-family: Consolas, Menlo, monospace; }
  blockquote { margin: 0; padding-left: 10pt; border-left: 3px solid #bfc5ce; color: #555f6d; }
  .meta { color: #555f6d; font-size: 9pt; margin-bottom: 12pt; }
`

/** In Markdown ra PDF qua hộp thoại in của trình duyệt (khung ẩn, không chạy script, không bị chặn cửa sổ bật lên). */
export function printMarkdown(markdown, title, meta = '') {
  const md = String(markdown ?? '').replace(/```mermaid[\s\S]*?```/g, '_(Sơ đồ — xem trong SmartSpec)_')
  const html = DOMPurify.sanitize(marked.parse(md), { FORBID_TAGS: ['style', 'form', 'input', 'iframe'] })
  const frame = document.createElement('iframe')
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  const safeTitle = DOMPurify.sanitize(String(title ?? 'SRS'), { ALLOWED_TAGS: [] })
  doc.open()
  doc.write(
    `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${safeTitle}</title><style>${PRINT_CSS}</style></head>` +
      `<body>${meta ? `<div class="meta">${DOMPurify.sanitize(meta, { ALLOWED_TAGS: [] })}</div>` : ''}${html}</body></html>`,
  )
  doc.close()
  return new Promise((resolve) => {
    const done = () => {
      setTimeout(() => frame.remove(), 1000)
      resolve()
    }
    setTimeout(() => {
      try {
        frame.contentWindow.focus()
        frame.contentWindow.print()
      } finally {
        done()
      }
    }, 300)
  })
}

/** format: 'docx' | 'pdf'. Trả về thông tin tài liệu (để báo số mục đã xuất). */
export async function exportSrs(versionId, format) {
  const srs = await fetchSrs(versionId)
  if (!srs) throw new Error('Không dựng được tài liệu SRS')
  const meta = `Phiên bản ${srs.version} · xuất ngày ${new Date().toLocaleDateString('vi-VN')}`
  if (format === 'docx') downloadBlob(markdownToDocx(srs.markdown, { subtitle: meta }), `${srs.fileName}.docx`)
  else await printMarkdown(srs.markdown, srs.fileName, meta)
  return srs
}
