import axiosClient from '@/utils/axiosClient'

/**
 * Dự án Công việc (id WorkHub) → dự án SmartSpec (id Mongo), tra qua liên kết ForgeBridge của các dự án người dùng
 * thấy được. Bộ nhớ đệm theo tab; gọi `forgetProjectMap()` sau khi tạo/nhận dự án mới.
 * (Khi Lõi giữ dự án ở một chỗ — giai đoạn 2 — hai id là một và file này bỏ đi.)
 */
let cache = null

async function build() {
  const map = new Map()
  const lists = await Promise.allSettled([axiosClient.get('/api/projects/myproject'), axiosClient.get('/api/projects/shared')])
  const projects = lists.flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value.data?.data) ? r.value.data.data : []))
  await Promise.allSettled(
    projects.map(async (p) => {
      const id = p._id ?? p.id
      const { data } = await axiosClient.get(`/api/workhub/projects/${id}`)
      const whId = data?.data?.workhub?.projectId
      if (whId) map.set(whId, id)
    }),
  )
  return map
}

export async function smartspecProjectOf(whProjectId) {
  cache ??= build().catch(() => new Map())
  let ss = (await cache).get(whProjectId)
  if (!ss) {
    // Dự án mới tạo/mới được mời: dựng lại một lần.
    cache = build().catch(() => new Map())
    ss = (await cache).get(whProjectId)
  }
  return ss ?? null
}

export function forgetProjectMap() {
  cache = null
}
