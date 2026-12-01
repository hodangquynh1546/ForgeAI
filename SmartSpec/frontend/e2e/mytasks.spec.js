import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// "Việc của tôi" của ForgeAI Agent (VS Code): đăng nhập thiết bị như extension (xin mã → duyệt trên web → lấy token),
// rồi gọi API Lõi bằng token thiết bị. Test tự dọn: xoá công việc đã tạo, thu hồi thiết bị.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

const API = process.env.E2E_API_URL ?? 'http://localhost:8000'

/** Gọi bằng phiên web đang đăng nhập; `/wh…` là module Công việc (nhận token Lõi). */
const asWeb = (page, path, init = {}) =>
  page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(path, {
        ...init,
        body: init.body ? JSON.stringify(init.body) : undefined,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      })
      return res.status === 204 ? null : res.json().catch(() => null)
    },
    { path, init },
  )

test('Việc của tôi: đăng nhập thiết bị, liệt kê việc được giao, đổi trạng thái', async ({ page, request }) => {
  // 1. extension xin mã
  const code = (await (await request.post(`${API}/api/devices/code`, { data: { name: 'E2E VS Code', platform: 'e2e' } })).json()).data
  expect(code.userCode).toBeTruthy()

  // 2. người dùng duyệt trên web
  await signIn(page)
  await page.goto(`/devices?code=${encodeURIComponent(code.userCode)}`)
  // có mã trên URL thì trang tự tra mã và hỏi xác nhận
  await expect(page.getByText(code.userCode)).toBeVisible()
  await page.getByRole('button', { name: 'Đồng ý' }).click()
  await expect(page.getByText('Đã cho phép')).toBeVisible()

  // 3. extension lấy token thiết bị
  const tok = (await (await request.post(`${API}/api/devices/token`, { data: { grantType: 'device_code', deviceCode: code.deviceCode } })).json()).data
  expect(tok.accessToken).toBeTruthy()
  const device = { Authorization: `Bearer ${tok.accessToken}` }

  // 4. một công việc giao cho chính mình trong dự án thử
  // cùng nguồn với "Việc của tôi": liên kết dự án Lõi ↔ Công việc mà Lõi đang giữ
  const rows = (await asWeb(page, '/api/work/projects'))?.data ?? []
  const whId = rows.find((r) => r.projectId === E2E.projectId)?.workProjectId
  expect(whId, 'dự án thử phải đã có dự án Công việc').toBeTruthy()
  const me = await asWeb(page, '/wh/api/me')
  const title = `E2E việc của tôi ${Date.now()}`
  const issue = await asWeb(page, `/wh/api/projects/${whId}/issues`, { method: 'POST', body: { type: 'TASK', title, priority: 'HIGH', assigneeId: me.id } })
  expect(issue?.id).toBeTruthy()

  try {
    // token web không dùng được cho API thiết bị
    const asWebToken = await asWeb(page, '/api/agent/my-tasks')
    expect(asWebToken?.success).not.toBe(true)

    const list = (await (await request.get(`${API}/api/agent/my-tasks`, { headers: device })).json()).data
    const project = list.find((p) => p.projectId === E2E.projectId)
    const mine = project?.tasks.find((t) => t.id === issue.id)
    expect(mine, 'công việc vừa giao phải có trong "Việc của tôi"').toBeTruthy()
    expect(mine.title).toBe(title)
    expect(mine.webUrl).toContain(`/project/${E2E.projectId}/work/issues/${issue.id}`)

    // đổi trạng thái từ VS Code → module Công việc thấy ngay
    const put = await request.put(`${API}/api/agent/my-tasks/${issue.id}/status`, { headers: device, data: { status: 'IN_PROGRESS' } })
    expect(put.ok()).toBeTruthy()
    expect((await asWeb(page, `/wh/api/issues/${issue.id}`)).issue.status).toBe('IN_PROGRESS')
    const bad = await request.put(`${API}/api/agent/my-tasks/${issue.id}/status`, { headers: device, data: { status: 'XYZ' } })
    expect(bad.status()).toBe(400)

    // việc đã xong thì không còn trong danh sách
    await request.put(`${API}/api/agent/my-tasks/${issue.id}/status`, { headers: device, data: { status: 'DONE' } })
    const after = (await (await request.get(`${API}/api/agent/my-tasks`, { headers: device })).json()).data
    expect(after.flatMap((p) => p.tasks).some((t) => t.id === issue.id)).toBe(false)
  } finally {
    await asWeb(page, `/wh/api/issues/${issue.id}`, { method: 'DELETE' })
    if (tok.deviceId) await asWeb(page, `/api/devices/${tok.deviceId}`, { method: 'DELETE' })
  }
})
