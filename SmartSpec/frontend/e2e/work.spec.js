import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// Phân hệ Công việc trong ứng dụng chung: Tổng quan, Backlog (thêm nhanh, sửa trên dòng), chi tiết công việc.
// Test tự tạo một công việc và xoá nó ở cuối, nên dữ liệu dự án được trả về như cũ.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

test('Công việc: tổng quan, backlog, chi tiết', async ({ page }) => {
  await signIn(page)
  const base = `/project/${E2E.projectId}/work`

  await page.goto(base)
  await expect(page.getByRole('heading', { name: 'Thông tin dự án' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Công việc', exact: true })).toBeVisible()

  await page.locator('.wk-tabs').getByText('Backlog').click()
  await expect(page).toHaveURL(new RegExp(`${base}/backlog$`))
  const title = `E2E công việc ${Date.now()}`
  await page.getByPlaceholder('Thêm công việc vào cuối Backlog…').fill(title)
  await page.getByRole('button', { name: 'Thêm', exact: true }).click()
  const row = page.locator('li.wk-issue', { hasText: title })
  await expect(row).toBeVisible()

  // Sửa trên dòng: trạng thái
  await row.getByLabel('Trạng thái').selectOption('IN_PROGRESS')
  await expect(row.getByLabel('Trạng thái')).toHaveValue('IN_PROGRESS')

  // Chi tiết: lịch sử ghi lại lần đổi trạng thái, bình luận, checklist
  await row.getByRole('link', { name: title }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.locator('.wk-history')).toContainText('đã đổi trạng thái')
  await page.getByLabel('Viết bình luận').fill('Bình luận e2e')
  await page.getByRole('button', { name: 'Gửi bình luận' }).click()
  await expect(page.locator('.wk-comment')).toContainText('Bình luận e2e')
  await page.getByLabel('Mục checklist').fill('Mục e2e')
  await page.locator('form', { has: page.getByLabel('Mục checklist') }).getByRole('button', { name: 'Thêm' }).click()
  await expect(page.getByText('Mục e2e')).toBeVisible()

  // Sửa qua form
  await page.getByRole('button', { name: 'Chỉnh sửa' }).click()
  await page.locator('form.wk-card input[type="number"][max="100"]').fill('5')
  await page.getByRole('button', { name: 'Lưu thay đổi' }).click()
  await expect(page.locator('.wk-facts')).toContainText('5')

  // Xoá → về Backlog, công việc biến mất
  await deleteOpenIssue(page)
  await expect(page).toHaveURL(new RegExp(`${base}/backlog$`))
  await expect(page.locator('li.wk-issue', { hasText: title })).toHaveCount(0)
})

/** Xoá công việc đang mở (nút Xóa của công việc, không phải của bình luận/checklist). */
async function deleteOpenIssue(page) {
  page.once('dialog', (d) => d.accept())
  await page.locator('button.wk-btn-danger', { hasText: 'Xóa' }).click()
}

// Dọn công việc E2E còn sót từ lần chạy hỏng trước, để dữ liệu dự án không phình ra.
test.beforeEach(async ({ page }) => {
  await signIn(page)
  await page.goto(`/project/${E2E.projectId}/work/backlog`)
  await expect(page.getByRole('heading', { name: /Product Backlog/ })).toBeVisible()
  await page.getByPlaceholder(/Tìm theo tiêu đề/).fill('E2E công việc')
  const leftover = page.locator('li.wk-issue a', { hasText: 'E2E công việc' })
  await page.waitForTimeout(1000)
  while ((await leftover.count()) > 0) {
    await leftover.first().click()
    await deleteOpenIssue(page)
    await expect(page).toHaveURL(/\/work\/backlog$/)
    await page.getByPlaceholder(/Tìm theo tiêu đề/).fill('E2E công việc')
    await page.waitForTimeout(1000)
  }
})

test('Công việc: Sprint, Board, Thành viên, Cài đặt hiển thị được', async ({ page }) => {
  const tabs = page.locator('.wk-tabs')
  await expect(tabs).toBeVisible()
  if (await tabs.getByText('Sprint', { exact: true }).count()) {
    await tabs.getByText('Sprint', { exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Sprint', exact: true })).toBeVisible()
  }
  await tabs.getByText('Board').click()
  await expect(page.locator('.wk-board, .wk-card').first()).toBeVisible()
  // Thành viên, Cài đặt, Nhật ký nằm trong nhóm "Quản lý" (hàng tab con)
  await tabs.getByText('Quản lý').click()
  const sub = page.locator('.wk-subtabs')
  await sub.getByText('Thành viên').click()
  await expect(page.getByRole('heading', { name: /Thành viên dự án/ })).toBeVisible()
  await expect(page.locator('.wk-table tbody tr').first()).toBeVisible()
  if (await sub.getByText('Cài đặt').count()) {
    await sub.getByText('Cài đặt').click()
    await expect(page.getByRole('heading', { name: 'Cột của Board' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Ngưỡng cảnh báo' })).toBeVisible()
    await sub.getByText('Nhật ký').click()
    await expect(page.locator('.wk-filters select[aria-label="Loại hành động"]')).toBeVisible()
  }
  // nhóm AI
  await tabs.getByText('AI', { exact: false }).first().click()
  await expect(page.getByRole('heading', { name: 'AI chia task từ use case' })).toBeVisible()
  await sub.getByText('Kiểm thử').click()
  await expect(page.getByRole('heading', { name: 'Độ phủ test theo use case' })).toBeVisible()
})

test('Công việc: Báo cáo, Tài liệu, Cuộc họp, Lịch, Trao đổi, Thông báo hiển thị được', async ({ page }) => {
  const tabs = page.locator('.wk-tabs')
  await tabs.getByText('Báo cáo').click()
  await expect(page.locator('nav[aria-label="Loại báo cáo"]')).toBeVisible()
  await page.locator('nav[aria-label="Loại báo cáo"]').getByText('Khối lượng việc').click()
  await expect(page.locator('.wk-error-line')).toHaveCount(0)

  await tabs.getByText('Tài liệu').click()
  await expect(page.getByText('Tất cả tài liệu')).toBeVisible()

  await tabs.getByText('Cuộc họp').click()
  await expect(page.getByRole('button', { name: 'Sắp tới' })).toBeVisible()
  await page.getByRole('link', { name: 'Xem lịch' }).click()
  await expect(page.locator('.wk-calendar')).toBeVisible()

  // Trao đổi mở kênh của dự án và kết nối realtime (ô soạn tin xuất hiện)
  await tabs.getByText('Trao đổi').click()
  await expect(page).toHaveURL(/\/work\/chat\/[0-9a-f-]+$/)
  await expect(page.getByLabel('Tin nhắn', { exact: true })).toBeVisible()

  await page.goto('/notifications')
  await expect(page.getByRole('heading', { name: 'Cách nhận thông báo' })).toBeVisible()
})
