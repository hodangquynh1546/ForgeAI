import axiosClient from '@/utils/axiosClient'

/**
 * Dự án Công việc (id WorkHub) → dự án của ứng dụng (id Lõi). Lõi giữ liên kết trên dự án (`work_link`), nên mỗi lần
 * tra chỉ là một lời gọi `GET /api/work/projects/by-work-id/:id` (trước đây hỏi ForgeBridge từng dự án). Bộ nhớ đệm
 * theo tab; gọi `forgetProjectMap()` sau khi tạo/nhận dự án mới.
 */
const cache = new Map()

export async function smartspecProjectOf(whProjectId) {
  if (cache.has(whProjectId)) return cache.get(whProjectId)
  try {
    const { data } = await axiosClient.get(`/api/work/projects/by-work-id/${encodeURIComponent(whProjectId)}`)
    const id = data?.data?.projectId ?? null
    if (id) cache.set(whProjectId, id)
    return id
  } catch {
    return null // chưa có dự án tương ứng (Lõi đang tạo) hoặc không được xem
  }
}

export function forgetProjectMap() {
  cache.clear()
}
