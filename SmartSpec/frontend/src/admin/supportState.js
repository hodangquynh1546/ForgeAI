import { reactive } from 'vue'

/** Số cuộc trò chuyện hỗ trợ có tin chưa đọc (huy hiệu ở menu quản trị; trang Hỗ trợ khách hàng cập nhật). */
export const adminSupport = reactive({ unread: 0 })
