import { inject } from 'vue'

/** Khoá provide/inject: WorkLayout cung cấp dự án Công việc cho mọi trang con. */
export const WORK_KEY = Symbol('work')

/**
 * {
 *   ssId, whId          — id dự án SmartSpec / id dự án Công việc (ref)
 *   project, members    — ref dữ liệu WorkHub
 *   workflow            — computed { names, enabled }
 *   can(permission)     — có quyền và dự án chưa lưu trữ
 *   active              — computed: dự án chưa lưu trữ
 *   tick                — ref tăng mỗi khi nên tải lại (thăm dò định kỳ, sau thao tác)
 *   bump()              — tăng tick
 *   issueLink(id)       — đường dẫn tới trang chi tiết công việc
 * }
 */
export function useWork() {
  const ctx = inject(WORK_KEY, null)
  if (!ctx) throw new Error('useWork() phải nằm trong WorkLayout')
  return ctx
}
