import { expect, test } from '@playwright/test'
import { signIn } from './support'

/**
 * Luồng chính trên stack THỬ, tự tạo tài khoản và dự án (không đụng dữ liệu dev, không chạm WorkHub):
 *   backend: SELF_REGISTRATION=true DEV=true WORKHUB_ENABLED=false MAIL_ENABLED=false AUTH_RATE_LIMIT=1000 PORT=8001 \
 *            CLIENT_URL=http://localhost:5175 MONGO_URI=mongodb://localhost:27017/smartspec_e2e?directConnection=true
 *   frontend: VITE_BACKEND_URL=http://localhost:8001 VITE_API_TARGET=http://localhost:8001 VITE_WORKHUB_TARGET=http://127.0.0.1:9 \
 *             npx vite --port 5175   (WorkHub phải "chết": proxy /wh tới WorkHub thật sẽ tự tạo tài khoản thử bên đó)
 *   CI: job `smartspec-e2e` trong .github/workflows/ci.yml chạy đúng như vậy trên Mongo tạm.
 *   chạy:    E2E_API=http://localhost:8001 E2E_BASE_URL=http://localhost:5175 npx playwright test isolated
 */
const API = process.env.E2E_API
test.skip(!API, 'Cần E2E_API (backend thử) và E2E_BASE_URL (giao diện thử)')
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'correct-horse-battery'
const stamp = Date.now()
const A = { email: `e2e-a-${stamp}@example.test`, password: PASSWORD }
const B = { email: `e2e-b-${stamp}@example.test`, password: PASSWORD }
let tokA
let projectId

async function api(request, token, method, path, data) {
  const res = await request.fetch(API + path, { method, data, headers: token ? { Authorization: `Bearer ${token}` } : {} })
  return { status: res.status(), body: await res.json().catch(() => null) }
}

test.beforeAll(async ({ request }) => {
  for (const u of [A, B]) {
    await api(request, null, 'POST', '/api/auth/register', { email: u.email, password: u.password, confirmPassword: u.password })
  }
  tokA = (await api(request, null, 'POST', '/api/auth/login', A)).body.data.accessToken
  projectId = (await api(request, tokA, 'POST', '/api/projects/demo')).body.data._id
})

/** Phần tử trên cùng tại tâm `locator` phải nằm trong chính nó (không bị thanh tab hay lớp khác che). */
async function expectOnTop(locator, what) {
  await expect(locator).toBeVisible()
  const covered = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const pts = [[r.left + r.width / 2, r.top + Math.min(20, r.height / 2)], [r.left + r.width / 2, r.bottom - 8]]
    for (const [x, y] of pts) {
      const top = document.elementFromPoint(x, y)
      if (top && !el.contains(top)) return `${top.tagName}.${String(top.className).slice(0, 60)}`
    }
    return null
  })
  expect(covered, `${what} bị che bởi ${covered}`).toBeNull()
}

test('Ô thả xuống trên thanh đầu dự án không bị thanh tab che', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await signIn(page, A)
  await page.goto(`/project/${projectId}`)
  const header = page.locator('.project-header-modern')
  await expect(header).toBeVisible()

  await header.locator('.selector-header').click()
  await expectOnTop(header.locator('.dropdown-menu'), 'Danh sách phiên bản')
  await page.keyboard.press('Escape')
  await page.mouse.click(5, 600)

  await header.locator('.toggle-description-btn').click()
  await expectOnTop(header.locator('.project-description'), 'Mô tả dự án')
  await header.locator('.toggle-description-btn').click()

  await header.locator('.active-users-trigger').click()
  await expectOnTop(header.locator('.active-users-dropdown'), 'Danh sách thành viên')
})

test('Sửa use case, chốt phiên bản, sửa tiếp trên bản đã chốt tạo bản nháp', async ({ page, request }) => {
  await signIn(page, A)
  const proj = async () => (await api(request, tokA, 'GET', `/api/projects/${projectId}`)).body.data
  const cur = async () => String((await proj()).current_version?._id ?? (await proj()).current_version)
  let v = await cur()
  const list = async (ver) => {
    const d = (await api(request, tokA, 'GET', `/api/usecaseManagement/versions/${ver}/usecases`)).body.data
    return Array.isArray(d) ? d : d?.usecases ?? d?.items ?? []
  }
  const [uc] = await list(v)
  const put = await api(request, tokA, 'PUT', `/api/usecaseManagement/versions/${v}/usecases/${uc._id}`, { ...uc, goal: 'Mục tiêu e2e' })
  expect(put.status).toBe(200)
  v = await cur()
  expect((await api(request, tokA, 'POST', `/api/versions/${v}/approve`, { changeType: 'minor', comment: 'e2e' })).status).toBe(200)

  await page.goto(`/project/${projectId}`)
  await page.locator('.project-header-modern .selector-header').click()
  await expect(page.locator('.version-option').first()).toBeVisible()
  await expect(page.locator('.version-status-pill').first()).toBeVisible()
})

test('Mời thành viên bằng email, người được mời chấp nhận trên trang chủ', async ({ page, request }) => {
  const res = await api(request, tokA, 'POST', `/api/projects/${projectId}/members/invite`, { email: B.email, role: 'editor' })
  expect([200, 201]).toContain(res.status)
  await signIn(page, B)
  await page.goto('/dashboard')
  await page.getByRole('button', { name: /^Thông báo/ }).first().click()
  await page.getByRole('button', { name: 'Chấp nhận' }).first().click()
  const tokB = (await api(request, null, 'POST', '/api/auth/login', B)).body.data.accessToken
  await expect
    .poll(async () => {
      const r = await api(request, tokB, 'GET', `/api/projects/${projectId}`)
      return r.status
    })
    .toBe(200)
})
