/** Nhãn và tiện ích dùng chung cho màn AI lập kế hoạch. */
export const AREAS = ['FE', 'BE', 'DB', 'QA', 'DEVOPS', 'DOC']
export const AREA_LABELS = { FE: 'Giao diện', BE: 'Backend', DB: 'CSDL', QA: 'Kiểm thử', DEVOPS: 'DevOps', DOC: 'Tài liệu' }
export const FIBONACCI = [1, 2, 3, 5, 8, 13, 21]

// Mã lỗi của Cổng AI / AI lập kế hoạch → câu dễ hiểu (thông điệp backend đã là tiếng Việt thì dùng luôn).
const CODES = {
  AI_NO_KEY: 'Hệ thống chưa có API key Claude hoạt động (hoặc key hết credit). Quản trị viên cần kiểm tra ở trang Quản trị.',
  AI_UNAVAILABLE: 'Không gọi được Claude lúc này. Thử lại sau ít phút.',
  AI_TRUNCATED: 'Câu trả lời của AI bị cắt ngang. Hãy chọn ít use case hơn rồi thử lại.',
  WORK_NOT_LINKED: 'Dự án chưa có phân hệ Công việc.',
  SESSION_TOKEN_REQUIRED: 'Hãy đăng nhập lại trên web rồi thử lại.',
}
export function apiError(e, fallback) {
  const d = e?.response?.data
  if (/credit balance is too low/i.test(d?.message ?? '')) return 'Key Claude đã hết credit. Quản trị viên cần nạp thêm hoặc thay key.'
  return CODES[d?.code] ?? d?.message ?? fallback
}
