/**
 * So sánh từng dòng (dãy con chung dài nhất). Trả null khi văn bản quá dài cho bảng bậc hai; khi đó chỉ xem từng bản.
 * (Chép từ WorkHub pages/documents/lineDiff.ts.)
 */
export function diffLines(before, after) {
  const a = before.split('\n')
  const b = after.split('\n')
  if (a.length * b.length > 4_000_000) return null
  const table = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  }
  const out = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', text: a[i] })
      i++
      j++
    } else if (table[i + 1][j] >= table[i][j + 1]) out.push({ kind: 'del', text: a[i++] })
    else out.push({ kind: 'add', text: b[j++] })
  }
  while (i < a.length) out.push({ kind: 'del', text: a[i++] })
  while (j < b.length) out.push({ kind: 'add', text: b[j++] })
  return out
}

/** Dòng đổi kèm 2 dòng ngữ cảnh; đoạn dài không đổi gập thành "…". */
export function foldDiff(lines) {
  const show = lines.map((l, i) => l.kind !== 'same' || lines.slice(Math.max(0, i - 2), i + 3).some((n) => n.kind !== 'same'))
  const rows = []
  lines.forEach((line, i) => {
    if (show[i]) rows.push({ kind: line.kind, text: `${line.kind === 'add' ? '+ ' : line.kind === 'del' ? '− ' : '  '}${line.text || ' '}` })
    else if (show[i - 1]) rows.push({ kind: 'fold', text: '…' })
  })
  return rows
}
