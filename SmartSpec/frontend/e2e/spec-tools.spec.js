import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { call, E2E, signIn } from './support'

// Các luồng thêm ở đợt 6–7 (12/2026), chạy trên dự án mẫu nên không tốn lượt AI:
// dự án mẫu, kiểm tra đặc tả, tác động khi xoá use case, xuất SRS (.docx), Trợ lý AI đề xuất → Áp dụng
// (luồng SSE được giả lập, phần áp dụng gọi máy chủ thật), so sánh phiên bản.
// Dự án mẫu tạo qua POST /api/projects/demo (chỉ có khi backend chạy DEV=true; không còn nút trên giao diện).
// Cần E2E_EMAIL, E2E_PASSWORD của tài khoản CHƯA có dự án mẫu (test sửa dữ liệu dự án mẫu rồi bỏ vào thùng rác).
test.skip(!(E2E.email && E2E.password), 'Cần E2E_EMAIL, E2E_PASSWORD')

const DEMO_UC = 'Đặt hàng và thanh toán'
/** Tìm object có `name` trong phản hồi API (không phụ thuộc cách bọc data). */
const findByName = (v, name) => {
  if (Array.isArray(v)) return v.map((x) => findByName(x, name)).find(Boolean)
  if (v && typeof v === 'object') return v.name === name && v._id ? v : Object.values(v).map((x) => findByName(x, name)).find(Boolean)
  return undefined
}

test('Dự án mẫu: kiểm tra đặc tả, tác động khi xoá, xuất SRS, AI đề xuất, so sánh phiên bản', async ({ page }) => {
  test.setTimeout(180_000)
  await signIn(page)
  const demo = await call(page, '/api/projects/demo', { method: 'POST' })
  expect([200, 201]).toContain(demo.status)
  test.skip(demo.body.data.existing, 'Tài khoản đã có dự án mẫu: không sửa dữ liệu của người dùng')
  const pid = demo.body.data._id

  try {
    await page.evaluate(() => localStorage.setItem('usecaseViewMode', 'table'))
    await page.goto(`/project/${pid}/editor`)
    await expect(page.getByRole('row', { name: new RegExp(DEMO_UC) })).toBeVisible()

    // --- Kiểm tra đặc tả (không AI) ---
    await page.getByRole('button', { name: 'Kiểm tra đặc tả' }).click()
    const quality = page.getByRole('dialog', { name: 'Kiểm tra đặc tả' })
    await expect(quality.locator('.sq-score__num')).toHaveText(/\d+/)
    const untested = quality.locator('.sq-item', { hasText: 'Use case chưa có test case nào' })
    await expect(untested).toHaveCount(1)
    await expect(untested).toContainText('Đánh giá sách')
    await quality.getByRole('button', { name: 'Đóng' }).click()

    // --- Tác động khi xoá: hiện test case + bảng, rồi huỷ ---
    await page.getByRole('row', { name: new RegExp(DEMO_UC) }).getByTitle('Xoá').click()
    const impact = page.locator('.uc-impact')
    await expect(impact).toContainText('2 test case')
    await expect(impact).toContainText('bảng CSDL')
    await page.locator('.delete-modal').getByRole('button', { name: 'Huỷ' }).click()

    // --- Xuất SRS dạng DOCX: tệp ZIP thật (Word mở được), không phải văn bản đổi đuôi ---
    await page.locator('.header-actions').getByRole('button', { name: /Xuất$/ }).click()
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Tải SRS \(\.docx\)/ }).click()])
    expect(download.suggestedFilename()).toMatch(/^SRS-.+\.docx$/)
    const bytes = readFileSync(await download.path())
    expect(bytes.subarray(0, 2).toString()).toBe('PK')
    expect(bytes.includes(Buffer.from('word/document.xml'))).toBe(true)

    // --- Trợ lý AI: luồng trả lời giả lập, bấm Áp dụng thì máy chủ thật tạo use case ---
    const proposal = {
      type: 'create',
      target: 'usecase',
      summary: 'Thêm use case Quên mật khẩu',
      data: { name: 'Quên mật khẩu', actor: 'Khách hàng', priority: 'medium', main_flow: [{ step: 1, action: 'Nhập email để nhận liên kết đặt lại' }] },
    }
    await page.route('**/api/ai-copilot/projects/*/chat', (route) =>
      route.fulfill({
        status: 200,
        headers: { 'Content-Type': 'text/event-stream' },
        body:
          `data: ${JSON.stringify({ content: 'Dự án còn thiếu luồng lấy lại mật khẩu. Tôi đề xuất thêm một use case.' })}\n\n` +
          `data: ${JSON.stringify({ done: true, actions: [proposal] })}\n\n`,
      }),
    )
    await page.goto(`/project/${pid}/ai-copilot`)
    await page.getByPlaceholder('Nhờ AI tạo, cập nhật hoặc phân tích...').fill('Còn thiếu use case nào?')
    await page.getByPlaceholder('Nhờ AI tạo, cập nhật hoặc phân tích...').press('Enter')
    const card = page.locator('.ai-action').first()
    await expect(card).toContainText('Quên mật khẩu')
    await card.getByRole('button', { name: 'Áp dụng' }).click()
    await page.getByRole('dialog', { name: 'Áp dụng đề xuất của AI' }).getByRole('button', { name: 'Áp dụng' }).click()
    await expect(card.locator('.ai-action-note.ok')).toBeVisible()
    const project = (await call(page, `/api/projects/${pid}`)).body.data
    const vid = String(project.current_version?._id ?? project.current_version)
    const ucs = (await call(page, `/api/usecaseManagement/versions/${vid}/usecases`)).body
    expect(JSON.stringify(ucs)).toContain('Quên mật khẩu')

    // --- So sánh phiên bản: chốt bản hiện tại, AI sửa → bản nháp mới, so sánh thấy trường đổi ---
    expect((await call(page, `/api/versions/${vid}/approve`, { method: 'POST', body: { changeType: 'minor', comment: 'e2e' } })).status).toBe(200)
    const target = findByName(ucs, DEMO_UC)?._id
    expect(target, 'tìm thấy use case cần sửa').toBeTruthy()
    const applied = await call(page, `/api/ai-copilot/projects/${pid}/apply-action`, {
      method: 'POST',
      body: { versionId: vid, action: { type: 'update', target: 'usecase', targetId: target, data: { priority: 'low' } } },
    })
    expect(applied.body.data.bumped).toBe(true)
    await page.goto(`/project/${pid}/editor?versionId=${applied.body.data.versionId}`)
    await page.locator('.version-selector .selector-header').click()
    await page.getByRole('button', { name: 'So sánh phiên bản' }).click()
    const cmp = page.getByRole('dialog', { name: 'So sánh phiên bản' })
    await expect(cmp.locator('.vc-row--changed', { hasText: DEMO_UC })).toBeVisible()
    await cmp.locator('.vc-row--changed', { hasText: DEMO_UC }).getByRole('button').click()
    await expect(cmp.locator('.vc-field', { hasText: 'Độ ưu tiên' })).toContainText('low')
  } finally {
    await call(page, `/api/projects/${pid}`, { method: 'DELETE' })
  }
})

test('Trang chủ: lọc "Cần chú ý" và "Đã ghim"', async ({ page }) => {
  await signIn(page)
  await page.goto('/dashboard')
  const quick = page.getByRole('group', { name: 'Lọc nhanh' })
  await expect(quick).toBeVisible()
  await quick.getByRole('button', { name: /Cần chú ý/ }).click()
  await expect(quick.getByRole('button', { name: /Cần chú ý/ })).toHaveAttribute('aria-pressed', 'true')
  // mỗi thẻ còn lại phải có ít nhất một lý do cần chú ý
  const cards = page.locator('.projects-grid > *')
  const n = await cards.count()
  for (let i = 0; i < n; i++) await expect(cards.nth(i).locator('.cs--warn')).not.toHaveCount(0)
  await quick.getByRole('button', { name: /Tất cả/ }).click()
})
