import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// Giai đoạn 2 (ForgeBridge tắt, `FORGE_MODE=core ForgeBridge/scripts/dev-all.sh start`): giao diện không được còn chỗ
// nào đòi liên kết WorkHub hay gọi Bridge. Ở chế độ Bridge test này tự bỏ qua.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

const api = (page, path) =>
  page.evaluate(async (path) => {
    const res = await fetch(path, { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })
    return res.json().catch(() => null)
  }, path)

test('Chế độ Lõi: chip dự án và tab Theo use case không còn phụ thuộc ForgeBridge', async ({ page }) => {
  await signIn(page)
  const status = (await api(page, '/api/workhub/status'))?.data
  test.skip(!status?.core, 'Stack đang chạy chế độ Bridge')

  const bridgeCalls = []
  page.on('request', (r) => {
    if (/\/api\/workhub\/(sso|link|projects\/[^/]+\/(sync|reconcile|paused|usecases\/[^/]+\/recreate))/.test(r.url())) bridgeCalls.push(r.url())
  })

  await page.goto(`/project/${E2E.projectId}/work/usecases`)
  const chip = page.locator('.wh-chip')
  await expect(chip).toContainText('Đã kết nối Công việc') // dự án đã có liên kết: chip phải cập nhật sau khi tải (reactive)
  await expect(chip).not.toContainText('ForgeBridge')
  await expect(page.getByRole('heading', { name: 'Chưa liên kết WorkHub' })).toHaveCount(0)

  // "Đối soát ngay" đọc thẳng module Công việc, không qua Bridge
  const refresh = page.getByRole('button', { name: /Đối soát ngay/ })
  if (await refresh.count()) await refresh.click()

  // nút ở chip mở mục Công việc ngay trong ứng dụng
  await chip.getByRole('button', { name: /Công việc/ }).click()
  await expect(page).toHaveURL(new RegExp(`/project/${E2E.projectId}/work`))

  expect(bridgeCalls, 'Không gọi API chỉ dành cho ForgeBridge').toEqual([])
})
