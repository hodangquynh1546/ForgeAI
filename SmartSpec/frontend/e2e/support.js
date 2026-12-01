/* global process */
import { expect } from '@playwright/test'

export const E2E = {
  email: process.env.E2E_EMAIL,
  password: process.env.E2E_PASSWORD,
  projectId: process.env.E2E_PROJECT_ID,
}
export const configured = Boolean(E2E.email && E2E.password && E2E.projectId)
export const ADMIN = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD }

/** Đăng nhập qua giao diện như người dùng thật. */
export async function signIn(page, who = E2E) {
  await page.goto('/login')
  await page.getByRole('textbox', { name: 'Email' }).fill(who.email)
  await page.getByRole('textbox', { name: /Mật khẩu/ }).fill(who.password)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/(dashboard|admin)/)
}
