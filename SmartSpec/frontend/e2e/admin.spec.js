import { expect, test } from '@playwright/test'
import { ADMIN, signIn } from './support'

// Trang quản trị ForgeAI: tổng quan + tình trạng hệ thống; AI (mức dùng, nhóm tài nguyên + hạn mức: tạo, sửa, xoá một nhóm thử);
// người dùng (cấp tài khoản thử → đổi vai trò → khoá/mở → đặt lại mật khẩu → xoá); nhật ký (tìm, chi tiết).
test.skip(!ADMIN.email || !ADMIN.password, 'Cần E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD')

test('Quản trị: hệ thống, mức dùng AI, nhóm hạn mức', async ({ page }) => {
  await signIn(page, ADMIN)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: /Hệ thống ForgeAI/ })).toBeVisible()
  await expect(page.locator('.svc').first()).not.toContainText('Đang kiểm tra', { timeout: 20_000 })
  await expect(page.getByRole('heading', { name: /Đồng bộ Lõi → Công việc/ })).toBeVisible()

  await page.locator('.ad-nav').getByRole('link', { name: 'AI và API key' }).click()
  await expect(page.getByRole('heading', { name: 'API key Claude' })).toBeVisible()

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

test('Quản trị: cấp, phân quyền, khoá, đặt lại mật khẩu, xoá tài khoản; nhật ký', async ({ page }) => {
  await signIn(page, ADMIN)
  page.on('dialog', (d) => d.accept())
  await page.goto('/admin/users')
  const email = `e2e-admin-${Date.now()}@example.test`
  await page.getByRole('button', { name: /Thêm người dùng/ }).click()
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Họ tên').fill('Người thử E2E')
  await page.getByLabel('Gửi email thông tin đăng nhập').uncheck()
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click()
  await expect(page.locator('.ad-secret', { hasText: email })).toBeVisible()

  const row = page.locator('tr', { hasText: email })
  await expect(row.getByText('Chờ đổi mật khẩu')).toBeVisible()
  await row.getByTitle('Cấp quyền quản trị').click()
  await expect(row.getByText('Quản trị viên')).toBeVisible()
  await row.getByTitle('Bỏ quyền quản trị').click()
  await expect(row.getByText('Người dùng', { exact: true })).toBeVisible()
  await row.getByTitle('Khoá tài khoản').click()
  await expect(row.getByText('Bị khoá')).toBeVisible()
  await row.getByTitle('Mở khoá').click()
  await expect(row.getByText('Hoạt động', { exact: true })).toBeVisible()
  await row.getByTitle('Đặt lại mật khẩu').click()
  await expect(page.locator('.ad-secret', { hasText: email })).toBeVisible()

  // không tự xoá/khoá chính mình
  const me = page.locator('tr', { hasText: '(bạn)' })
  await expect(me.getByTitle('Xoá tài khoản')).toBeDisabled()
  await expect(me.getByTitle('Khoá tài khoản')).toBeDisabled()

  await row.getByTitle('Xoá tài khoản').click()
  await expect(page.locator('tr', { hasText: email })).toHaveCount(0)

  await page.locator('.ad-nav').getByRole('link', { name: 'Nhật ký' }).click()
  await expect(page.locator('.ad-table tbody tr').first()).toBeVisible()
  await page.getByLabel('Tìm trong nhật ký').fill('Đăng nhập')
  await page.locator('.ad-table tbody tr').first().click()
  await expect(page.getByText('Mã nhật ký')).toBeVisible()

  await page.locator('.ad-nav').getByRole('link', { name: 'Dự án' }).click()
  await expect(page.getByRole('heading', { name: 'Dự án', exact: true })).toBeVisible()
})
