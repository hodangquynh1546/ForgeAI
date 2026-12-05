import { wh } from './client'

/** Thao tác nhanh trên một công việc, dùng chung cho sửa trên dòng và sửa hàng loạt ở Backlog. */
export const setIssueStatus = (id, status) => wh(`/api/issues/${id}/status`, { method: 'PUT', body: { status } })
export const setIssueAssignee = (id, assigneeId) => wh(`/api/issues/${id}/assignee`, { method: 'PUT', body: { assigneeId: assigneeId || null } })
export const deleteIssue = (id) => wh(`/api/issues/${id}`, { method: 'DELETE' })

/** Endpoint sửa nhận toàn bộ công việc: đọc bản đầy đủ trước để không đổi trường khác. */
async function updateIssueFields(id, patch) {
  const d = (await wh(`/api/issues/${id}`)).issue
  await wh(`/api/issues/${id}`, {
    method: 'PUT',
    body: {
      type: d.type,
      title: d.title,
      description: d.description ?? null,
      priority: d.priority,
      refinement: d.refinement,
      parentId: d.parent?.id ?? null,
      startDate: d.startDate,
      dueDate: d.dueDate,
      storyPoints: d.storyPoints,
      originalEstimateMinutes: d.originalEstimateMinutes,
      remainingEstimateMinutes: d.remainingEstimateMinutes,
      acceptanceCriteria: d.acceptanceCriteria ?? null,
      labels: d.labels,
      ...patch,
    },
  })
}

export const setIssuePriority = (id, priority) => updateIssueFields(id, { priority })
/** Story Points: số nguyên 0–100, `null` là bỏ ước lượng. */
export const setIssuePoints = (id, storyPoints) => updateIssueFields(id, { storyPoints })
