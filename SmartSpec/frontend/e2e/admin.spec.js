import { expect, test } from '@playwright/test'
import { ADMIN, signIn } from './support'

// Trang quản trị ForgeAI: tình trạng hệ thống, mức dùng AI, nhóm tài nguyên + hạn mức (tạo, sửa, xoá một nhóm thử).
test.skip(!ADMIN.email || !ADMIN.password, 'Cần E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD')

test('Quản trị: hệ thống, mức dùng AI, nhóm hạn mức', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: /Hệ thống ForgeAI/ })).toBeVisible()
  await expect(page.locator('.svc').first()).not.toContainText('Đang kiểm tra', { timeout: 20_000 })
  await expect(page.getByRole('heading', { name: /Đồng bộ Lõi → Công việc/ })).toBeVisible()

  const usage = page.locator('section.usage')
  await expect(usage.getByRole('heading', { name: /Mức dùng AI/ })).toBeVisible()
  for (const by of ['Dự án', 'Model', 'Ngày', 'Người dùng']) {
    await usage.getByRole('button', { name: by, exact: true }).click()
    await expect(usage.getByText('Đang tải…')).toHaveCount(0)
  }

  const groups = page.locator('section.groups')
  const name = `E2E nhóm ${Date.now()}`
  await groups.getByRole('button', { name: /Tạo nhóm/ }).click()
  await groups.getByLabel('Tên nhóm').fill(name)
  await groups.getByLabel('Token mỗi người').fill('100000')
  await groups.getByLabel('Chi phí cả nhóm (USD)').fill('25')
  await groups.getByLabel('Khi vượt hạn mức').selectOption('warn')
  await groups.getByRole('button', { name: 'Lưu nhóm' }).click()
  const card = groups.locator('article.card', { hasText: name })
  await expect(card).toContainText('Mỗi người/tháng: 100.000 token')
  await expect(card).toContainText('vượt thì chỉ cảnh báo')
  await expect(card).toContainText('$0/$25')

  await card.getByRole('button', { name: 'Sửa' }).click()
  await expect(groups.getByLabel('Token mỗi người')).toHaveValue('100000')
  await groups.getByLabel('Token mỗi người').fill('200000')
  await groups.getByRole('button', { name: 'Lưu nhóm' }).click()
  await expect(card).toContainText('200.000 token')

  page.once('dialog', (d) => d.accept())
  await card.getByRole('button', { name: 'Xoá' }).click()
  await expect(groups.locator('article.card', { hasText: name })).toHaveCount(0)
})
