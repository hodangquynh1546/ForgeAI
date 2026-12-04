import { reactive } from 'vue'

/**
 * Hộp thoại của ứng dụng thay cho confirm/prompt/alert của trình duyệt (hộp "localhost:5174 says…").
 * Dùng ở bất kỳ đâu, không cần đặt component:
 *   if (!(await appConfirm('Xoá dự án X?'))) return
 *   const name = await appPrompt('Tên hiển thị', { value: 'cũ' })   // null nếu huỷ
 *   appAlert('Lưu thất bại')                                         // không cần await
 * Component hiển thị: components/ui/GlobalDialog.vue (gắn một lần trong App.vue).
 */
export const dialogState = reactive({ queue: [] })

// Câu bắt đầu bằng các động từ này là thao tác phá huỷ/khó hoàn tác → nút đỏ, nhãn nút lấy theo động từ.
const DANGER_VERBS = ['Xoá vĩnh viễn', 'Xóa vĩnh viễn', 'Xoá', 'Xóa', 'Khoá', 'Khóa', 'Thu hồi', 'Huỷ', 'Hủy', 'Rời', 'Bỏ', 'Đổi khoá', 'Lưu trữ', 'Chuyển quyền', 'Đưa']

function guess(message) {
  const text = String(message ?? '').trim()
  const verb = DANGER_VERBS.find((v) => text.startsWith(v))
  return verb ? { danger: !['Lưu trữ', 'Đưa'].includes(verb) || /thùng rác/i.test(text), confirmLabel: verb } : { danger: false, confirmLabel: 'Đồng ý' }
}

function open(kind, message, opts = {}) {
  return new Promise((resolve) => {
    const g = kind === 'confirm' ? guess(message) : { danger: false, confirmLabel: kind === 'alert' ? 'Đóng' : 'Lưu' }
    dialogState.queue.push({
      id: Math.random().toString(36).slice(2),
      kind,
      message: String(message ?? ''),
      title: opts.title ?? (kind === 'alert' ? 'Thông báo' : kind === 'prompt' ? 'Nhập thông tin' : g.confirmLabel !== 'Đồng ý' ? `Xác nhận ${g.confirmLabel.toLowerCase()}` : 'Xác nhận'),
      danger: opts.danger ?? g.danger,
      confirmLabel: opts.confirmLabel ?? g.confirmLabel,
      label: opts.label ?? '',
      placeholder: opts.placeholder ?? '',
      value: opts.value ?? '',
      required: !!opts.required,
      resolve,
    })
  })
}

export const appConfirm = (message, opts) => open('confirm', message, opts)
export const appPrompt = (message, opts) => open('prompt', message, opts)
export const appAlert = (message, opts) => open('alert', message, opts)

export function closeDialog(item, result) {
  const i = dialogState.queue.indexOf(item)
  if (i >= 0) dialogState.queue.splice(i, 1)
  item.resolve(result)
}
