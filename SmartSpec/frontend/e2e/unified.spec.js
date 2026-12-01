import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// Cổng 2 (phần giao diện): một chuông thông báo cho cả Đặc tả và Công việc, một dòng thời gian nhật ký cho dự án.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

test('Chuông thông báo chung và nhật ký dự án gộp', async ({ page }) => {
  await signIn(page)

  // Chuông ở trang chủ và ở trang dự án, mở ra là danh sách chung
  await page.goto('/dashboard')
  await page.locator('button.nb-btn').click()
  await expect(page.getByRole('dialog', { name: 'Thông báo' })).toBeVisible()
  await page.getByRole('button', { name: 'Xem tất cả và cách nhận thông báo' }).click()
  await expect(page).toHaveURL(/\/notifications$/)
  const sources = page.locator('[aria-label="Nguồn"]')
  await expect(sources.getByRole('button', { name: /Đặc tả/ })).toBeVisible()
  await expect(sources.getByRole('button', { name: /Công việc/ })).toBeVisible()
  await expect(page.locator('.wk-error-line')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Cách nhận thông báo' })).toBeVisible()

  // Tab Nhật ký của dự án: có bộ lọc "Công việc" và có bản ghi từ phần Công việc
  await page.goto(`/project/${E2E.projectId}/output`)
  await expect(page.locator('.nb-btn')).toBeVisible()
  await expect(page.locator('.log-line').first()).toBeVisible()
  await page.locator('.filter-icon-btn-compact').first().click()
  await page.locator('.filter-option', { hasText: 'Công việc' }).click()
  await expect(page.locator('.log-line').first()).toBeVisible()
})
