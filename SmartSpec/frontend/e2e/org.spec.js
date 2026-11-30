import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// Trang tổ chức (workspace, team, nhật ký) và lời mời qua liên kết: tạo liên kết, mở trang nhận lời mời, thu hồi.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

test('Tổ chức: workspace, team, lời mời liên kết, nhật ký', async ({ page }) => {
  await signIn(page)
  await page.goto('/org')
  await expect(page.getByRole('heading', { name: 'Workspace của bạn' })).toBeVisible()

  // Workspace đầu tiên có team
  const wsLink = page.locator('a.wk-link-row[href^="/org/workspaces/"]').first()
  await expect(wsLink).toBeVisible()
  await wsLink.click()
  await expect(page.getByRole('heading', { name: 'Thành viên', exact: false }).first()).toBeVisible()
  const wsUrl = page.url()

  const teamLink = page.locator('a.wk-link-row[href^="/org/teams/"]').first()
  if (await teamLink.count()) {
    await teamLink.click()
    await expect(page.getByRole('heading', { name: 'Mời vào team' })).toBeVisible()

    // Tạo liên kết mời → trang nhận lời mời trong app → thu hồi
    await page.getByRole('radio', { name: 'Liên kết mời' }).check()
    await page.getByRole('button', { name: 'Tạo liên kết' }).click()
    const code = page.locator('code.wk-code')
    await expect(code).toContainText('/invitations/')
    const link = (await code.textContent()).trim()
    expect(link.startsWith(new URL(page.url()).origin)).toBe(true)
    const teamUrl = page.url()

    await page.goto(link)
    await expect(page.getByRole('heading', { name: 'Bạn được mời tham gia' })).toBeVisible()
    await expect(page.getByText(/mời bạn tham gia/)).toBeVisible()

    await page.goto(teamUrl)
    page.on('dialog', (d) => d.accept())
    // Chỉ đụng tới lời mời dạng liên kết (thứ test vừa tạo), không thu hồi lời mời email thật
    const revoke = page.locator('.wk-between', { hasText: 'Liên kết mời' }).getByRole('button', { name: 'Thu hồi' })
    await expect(revoke.first()).toBeVisible()
    const before = await revoke.count()
    await revoke.first().click()
    await expect(revoke).toHaveCount(before - 1)
  }

  await page.goto(`${wsUrl}/audit`)
  await expect(page.getByRole('columnheader', { name: 'Thời gian' })).toBeVisible()
  await page.goto('/org/activity')
  await expect(page.getByRole('heading', { name: 'Hoạt động của tôi' })).toBeVisible()
  expect(E2E.projectId).toBeTruthy()
})
