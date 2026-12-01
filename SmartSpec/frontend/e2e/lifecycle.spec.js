import { expect, test } from '@playwright/test'
import { configured, signIn } from './support'

// Vòng đời đặc tả → công việc → kiểm thử trên một dự án thử RIÊNG (tạo ở Lõi, vào thùng rác khi xong), vì test phải
// chốt phiên bản đặc tả và gửi báo cáo CI, không nên làm bẩn dự án E2E dùng chung:
//  1. (chỉ chế độ Lõi: cờ do sự kiện Lõi gửi) chốt phiên bản → sửa use case → chốt phiên bản mới → task gắn use case có
//     cờ "Yêu cầu đã thay đổi" + diff → Giữ.
//  2. báo cáo CI có test hỏng → "Tạo Bug" ở tab Kiểm thử → Bug có nhãn ci-test, không tạo trùng.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

const call = (page, path, init = {}) =>
  page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(path, {
        ...init,
        body: init.body ? JSON.stringify(init.body) : undefined,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      })
      const body = res.status === 204 ? null : await res.json().catch(() => null)
      return { status: res.status, body }
    },
    { path, init },
  )

const usecase = (goal) => ({
  usecases: [{ name: 'Đặt hàng', description: 'Khách đặt hàng', actor: 'Khách', goal, main_flow: [{ step: 1, actor: 'Khách', action: 'bấm đặt hàng', expected_result: 'có đơn' }] }],
})

async function until(fn, what, ms = 60_000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error(`Hết thời gian chờ: ${what}`)
    await new Promise((r) => setTimeout(r, 1000))
  }
}

/** Tạo dự án thử ở Lõi, chờ có dự án Công việc, chạy `fn`, rồi bỏ vào thùng rác (dự án Công việc được lưu trữ). */
async function withTempProject(page, label, fn) {
  const created = await call(page, '/api/projects', { method: 'POST', body: { name: `E2E ${label} ${Date.now()}`, description: 'Dự án thử, tự vào thùng rác', language: 'vi-VN' } })
  expect(created.status).toBe(201)
  const pid = created.body.data._id
  try {
    const whId = await until(async () => ((await call(page, '/api/work/projects')).body?.data ?? []).find((r) => r.projectId === pid)?.workProjectId, 'dự án Công việc')
    await fn({ pid, whId })
  } finally {
    await call(page, `/api/projects/${pid}`, { method: 'DELETE' })
  }
}

test('Yêu cầu đổi: task gắn use case có cờ và diff, quyết định Giữ', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page)
  test.skip(!(await call(page, '/api/workhub/status')).body?.data?.core, 'Cờ yêu cầu đổi chỉ có ở chế độ Lõi (giai đoạn 2)')
  const stamp = Date.now()
  await withTempProject(page, 'yêu cầu', async ({ pid, whId }) => {
    // phiên bản 1: một use case, chốt
    const versions = (await call(page, `/api/versions/project/${pid}`)).body.data
    const v1 = (await call(page, `/api/import/versions/${versions[0]._id}/usecases`, { method: 'POST', body: usecase('Có đơn hàng') })).body.data.versionId
    expect((await call(page, `/api/versions/${v1}/approve`, { method: 'POST', body: { changeType: 'minor' } })).status).toBe(200)
    const ucs = (await call(page, `/api/usecaseManagement/versions/${v1}/usecases`)).body.data
    const uc = (ucs.usecases ?? ucs)[0]
    const lineage = String(uc.lineage_id || uc._id)
    // Lõi ghi mốc so sánh 10 giây sau khi phiên bản hoàn tất
    await page.waitForTimeout(12_000)

    // task gắn use case
    const issue = (await call(page, `/wh/api/projects/${whId}/issues`, { method: 'POST', body: { type: 'TASK', title: `E2E theo use case ${stamp}` } })).body
    expect((await call(page, `/wh/api/issues/${issue.id}/usecase`, { method: 'PUT', body: { usecaseId: lineage } })).status).toBe(200)

    // phiên bản 2: sửa mục tiêu (bản đã chốt tự bump), chốt
    const v2 = (await call(page, `/api/import/versions/${v1}/usecases`, { method: 'POST', body: usecase('Có đơn hàng và email xác nhận') })).body.data.versionId
    expect(v2).not.toBe(v1)
    expect((await call(page, `/api/versions/${v2}/approve`, { method: 'POST', body: { changeType: 'minor' } })).status).toBe(200)
    await until(async () => (await call(page, `/wh/api/issues/${issue.id}`)).body?.issue?.spec?.change, 'cờ yêu cầu đã thay đổi')

    await page.goto(`/project/${pid}/work/issues/${issue.id}`)
    await expect(page.getByRole('heading', { name: /Yêu cầu đã thay đổi/ })).toBeVisible()
    await expect(page.getByText('email xác nhận')).toBeVisible()
    await page.getByRole('button', { name: 'Giữ, theo phiên bản mới' }).click()
    await expect(page.getByRole('heading', { name: /Yêu cầu đã thay đổi/ })).toHaveCount(0)
    expect((await call(page, `/wh/api/issues/${issue.id}`)).body.issue.spec.change).toBeFalsy()
  })
})

test('Test CI hỏng thành Bug: tạo từ tab Kiểm thử, không tạo trùng', async ({ page }) => {
  test.setTimeout(120_000)
  await signIn(page)
  const stamp = Date.now()
  await withTempProject(page, 'kiểm thử', async ({ pid, whId }) => {
    // báo cáo CI: một test đạt, một test hỏng
    const junit = `<?xml version="1.0"?><testsuite name="e2e" tests="2" failures="1">
      <testcase classname="cart" name="tính tổng ${stamp}"/>
      <testcase classname="cart" name="áp mã giảm giá ${stamp}"><failure message="expected 90, got 100">AssertionError: expected 90, got 100</failure></testcase>
    </testsuite>`
    const sent = await call(page, `/api/ci/projects/${pid}/reports`, { method: 'POST', body: { branch: 'main', files: [{ name: 'junit.xml', content: junit }] } })
    expect(sent.status).toBe(201)

    await page.goto(`/project/${pid}/work/testing`)
    await page.getByRole('button', { name: 'Chi tiết' }).first().click()
    const row = page.locator('.ts-cases li', { hasText: `áp mã giảm giá ${stamp}` })
    await row.getByRole('button', { name: 'Tạo Bug' }).click()
    await expect(row.getByRole('link', { name: /-\d+$/ })).toBeVisible()
    await expect(page.locator('.ts-cases li', { hasText: `tính tổng ${stamp}` }).getByRole('button', { name: 'Tạo Bug' })).toHaveCount(0) // test đạt: không có nút

    const bugs = (await call(page, `/wh/api/projects/${whId}/issues?type=BUG&label=ci-test`)).body.items
    expect(bugs).toHaveLength(1)
    expect(bugs[0].title).toContain(`áp mã giảm giá ${stamp}`)

    // mở lại: Bug đang mở được nhận ra, không có nút tạo trùng
    await page.reload()
    await page.getByRole('button', { name: 'Chi tiết' }).first().click()
    await expect(page.locator('.ts-cases li', { hasText: `áp mã giảm giá ${stamp}` }).getByRole('link', { name: bugs[0].key })).toBeVisible()
  })
})
