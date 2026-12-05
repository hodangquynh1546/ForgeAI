// Giới hạn gửi đầu vào lên máy chủ (backend app.ts: express-fileupload).
// - Tệp: tối đa 200 MB/tệp (abortOnLimit → quá cỡ là cả yêu cầu bị huỷ).
// - Văn bản dán: gửi kèm dạng trường form, busboy mặc định chỉ nhận 1 MB và CẮT phần thừa không báo lỗi.
export const MAX_FILE_BYTES = 200 * 1024 * 1024
export const MAX_TEXT_BYTES = 1024 * 1024
/** Tệp lớn hơn mức này vẫn gửi được nhưng nên báo trước (tải lâu, AI xử lý lâu). */
export const LARGE_FILE_BYTES = 25 * 1024 * 1024

export const formatBytes = (n) =>
  n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 10 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`

export const textBytes = (s) => new TextEncoder().encode(String(s ?? '')).length

/** Chia tệp thành gửi được / quá cỡ, kèm câu báo cho người dùng (rỗng nếu không có gì cần báo). */
export function checkFileSizes(files) {
  const ok = files.filter((f) => f.size <= MAX_FILE_BYTES)
  const tooBig = files.filter((f) => f.size > MAX_FILE_BYTES)
  const large = ok.filter((f) => f.size > LARGE_FILE_BYTES)
  const notes = []
  if (tooBig.length) {
    notes.push(
      `Bỏ qua ${tooBig.length} tệp vượt ${formatBytes(MAX_FILE_BYTES)}: ${tooBig.map((f) => `${f.name} (${formatBytes(f.size)})`).slice(0, 3).join(', ')}${tooBig.length > 3 ? '…' : ''}`,
    )
  }
  if (large.length) notes.push(`${large.length} tệp lớn hơn ${formatBytes(LARGE_FILE_BYTES)}: tải lên và phân tích sẽ lâu hơn`)
  return { ok, tooBig, note: notes.join('. ') }
}
