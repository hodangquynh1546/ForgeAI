/* global process */
import { expect } from '@playwright/test'

export const E2E = {
  email: process.env.E2E_EMAIL,
  password: process.env.E2E_PASSWORD,
  projectId: process.env.E2E_PROJECT_ID,
}
export const configured = Boolean(E2E.email && E2E.password && E2E.projectId)

/** Đăng nhập qua giao diện như người dùng thật. */
export async function signIn(page) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(E2E.email)
  await page.getByRole('textbox', { name: /Mật khẩu/ }).fill(E2E.password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/(dashboard|admin)/)
}
