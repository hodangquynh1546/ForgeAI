/** Nhãn và tiện ích chung của nhóm tab "Phát hành" (Cổng 5). */
export const DEPLOY_STATUS = {
  QUEUED: 'Đang chờ', IN_PROGRESS: 'Đang deploy', SUCCESS: 'Thành công', FAILURE: 'Thất bại', CANCELLED: 'Đã huỷ',
}
export const ERROR_STATUS = { OPEN: 'Đang mở', IGNORED: 'Bỏ qua', RESOLVED: 'Đã sửa' }
export const RELEASE_STATUS = { DRAFT: 'Bản nháp', RELEASED: 'Đã phát hành' }
export const SOURCE = { github_actions: 'GitHub Actions', api: 'CI khác' }
export const ACTIVE_DEPLOY = ['QUEUED', 'IN_PROGRESS']

/** Thông báo lỗi API (Lõi trả { code, message }). */
export const apiError = (e, fallback = 'Có lỗi xảy ra') => e?.response?.data?.message || e?.message || fallback
