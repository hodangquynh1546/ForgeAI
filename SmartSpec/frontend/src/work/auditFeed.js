import axiosClient from '@/utils/axiosClient'
import { wh } from './client'
import { auditActionLabel, auditDetail } from './auditLabels'

/**
 * Nhật ký phần Công việc (WorkHub audit log) của một dự án SmartSpec, đổi sang dạng bản ghi log của SmartSpec để tab
 * "Nhật ký" của dự án hiện chung một dòng thời gian. Trả `{ items, note }`: `note` giải thích khi không đọc được
 * (dự án chưa liên kết, hoặc người dùng không có quyền UPDATE_PROJECT bên Công việc).
 */
export async function loadWorkAudit(ssProjectId, size = 200) {
  let whId = null
  try {
    // Liên kết dự án do Lõi giữ (`work_link`), chạy được cả khi ForgeBridge đã tắt.
    const { data } = await axiosClient.get('/api/work/projects')
    whId = (data?.data ?? []).find((p) => p.projectId === String(ssProjectId))?.workProjectId ?? null
  } catch {
    whId = null
  }
  if (!whId) return { items: [], note: null }
  try {
    // Chỉ quản lý dự án (UPDATE_PROJECT) đọc được nhật ký: hỏi quyền trước để thành viên thường không gọi rồi nhận 403
    // (mỗi lần mở tab Nhật ký trước đây sinh một cảnh báo "Missing project permission" bên WorkHub).
    const project = await wh(`/api/projects/${whId}`)
    if (!(project?.permissions ?? []).includes('UPDATE_PROJECT')) return { items: [], note: 'Nhật ký phần Công việc chỉ hiện với quản lý dự án.' }
    const page = await wh(`/api/projects/${whId}/audit-log?size=${size}`)
    // Dự án Công việc được tạo kèm dự án Đặc tả: nhật ký Đặc tả đã có dòng "đã tạo dự án", bỏ bản trùng bên Công việc
    const items = (page.items ?? []).filter((e) => !/^project[._]create$/i.test(String(e.action ?? '')))
    return { items: items.map(toActivity), note: null }
  } catch (e) {
    const forbidden = e?.status === 403
    return { items: [], note: forbidden ? 'Nhật ký phần Công việc chỉ hiện với quản lý dự án.' : 'Không tải được nhật ký phần Công việc.' }
  }
}

function toActivity(e) {
  const actor = e.actorName ?? 'Hệ thống'
  const detail = e.detail ? auditDetail(e.detail) : ''
  const message = `${actor}: ${auditActionLabel(e.action)}${e.targetLabel ? ` · ${e.targetLabel}` : ''}${detail ? ` (${detail})` : ''}${e.outcome === 'FAILED' ? ' · thất bại' : ''}`
  return {
    _id: `work:${e.id}`,
    source: 'work',
    created_at: e.createdAt,
    action: String(e.action ?? '').toLowerCase(),
    target_type: 'work',
    user_id: { name: e.actorName ?? 'Hệ thống' },
    details: { message },
  }
}
