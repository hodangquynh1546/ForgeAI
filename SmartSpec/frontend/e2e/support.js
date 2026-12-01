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

/** Gọi API bằng phiên web đang đăng nhập (`/wh…` là module Công việc). Trả { status, body }. */
export const call = (page, path, init = {}) =>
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

export async function until(fn, what, ms = 60_000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await fn()
    if (v) return v
    if (Date.now() > end) throw new Error(`Hết thời gian chờ: ${what}`)
    await new Promise((r) => setTimeout(r, 1000))
  }
}

/** Tạo dự án thử ở Lõi, chờ có dự án Công việc, chạy `fn`, rồi bỏ vào thùng rác (dự án Công việc được lưu trữ). */
export async function withTempProject(page, label, fn) {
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
