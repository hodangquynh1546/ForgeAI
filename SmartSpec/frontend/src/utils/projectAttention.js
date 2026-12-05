// Dự án "cần chú ý" ở trang chủ: có test case lỗi, test case cần xem lại (use case nguồn đã đổi),
// hoặc có use case mà chưa có test case nào. `summary` lấy từ GET /api/projects/summary.
export function attentionReasons(summary) {
  if (!summary) return []
  const out = []
  if (summary.failed) out.push({ key: 'failed', icon: 'error', text: `${summary.failed} test lỗi` })
  if (summary.review) out.push({ key: 'review', icon: 'rule', text: `${summary.review} test cần xem lại` })
  if (summary.usecases && !summary.testcases) out.push({ key: 'untested', icon: 'help', text: 'Chưa có test case' })
  return out
}
