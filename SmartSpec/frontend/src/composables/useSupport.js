import { reactive } from 'vue'

/**
 * Trạng thái chung của khung chat hỗ trợ (góc dưới bên phải). Nơi khác mở khung bằng `openSupport('bot' | 'admin', draft)`
 * hoặc sự kiện window `forge:support` (bảng lệnh Ctrl+K, thông báo "Quản trị viên đã trả lời").
 */
export const support = reactive({ open: false, tab: 'bot', draft: '', unread: 0 })

export function openSupport(tab = 'bot', draft = '') {
  support.tab = tab === 'admin' ? 'admin' : 'bot'
  if (draft) support.draft = draft
  support.open = true
}

/** Đổi đường dẫn tương đối của bài hướng dẫn thành trang thật (`tab` cần một dự án đang mở). */
export function helpTarget(article, projectId) {
  if (article?.to) return article.to
  if (article?.tab) return projectId ? `/project/${projectId}/${article.tab}` : null
  return null
}

/** Hiển thị câu trả lời của bot an toàn: thoát HTML rồi chỉ cho **đậm** và xuống dòng. */
export function renderBotText(text) {
  const esc = String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  return esc.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '<code>$1</code>')
}
