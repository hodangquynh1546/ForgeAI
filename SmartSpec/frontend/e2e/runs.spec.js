import { expect, test } from '@playwright/test'
import { call, configured, E2E, signIn } from './support'

// Cổng 4 – AI làm task. Lượt chạy và kho GitHub được giả lập (page.route): agent thật cần GitHub App + máy dev có
// VS Code, không có trong môi trường test. Kiểm tra giao diện hiển thị PR/CI/test và gửi đúng thao tác về Lõi.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

const run = (over = {}) => ({
  id: 'r1', projectId: E2E.projectId, status: 'NEEDS_INFO', attempt: 1, parentRunId: null,
  task: { work_issue_id: 'x', key: 'E2E-1', title: 'Đăng nhập' },
  repo: { full_name: 'vidu/kho', base_branch: 'main' }, branch: 'ai/E2E-1-dang-nhap',
  pr: { number: 7, url: 'https://github.com/vidu/kho/pull/7', review_state: 'changes_requested' },
  ci: { status: 'completed', conclusion: 'failure', url: 'https://github.com/vidu/kho/actions/runs/1' },
  result: { summary: 'Đã thêm API đăng nhập', files_changed: ['src/auth.ts'], tests: { command: 'npm test', passed: 9, failed: 1, skipped: 0, ok: false, output: 'Tests: 1 failed, 9 passed' }, cost_usd: 0.25, tokens: 50000 },
  question: 'Khoá tài khoản sau mấy lần sai?', error: null, budgetUsd: null,
  events: [{ at: new Date().toISOString(), type: 'question', message: 'Khoá tài khoản sau mấy lần sai?' }],
  createdAt: new Date().toISOString(), startedAt: new Date().toISOString(), finishedAt: null,
  ...over,
})

test('AI làm task: xem lượt chạy, trả lời câu hỏi, huỷ, giao cho AI', async ({ page }) => {
  await signIn(page)
  let current = run()
  const posted = []
  await page.route('**/api/github/projects/*', (route) =>
    route.fulfill({ json: { success: true, data: { enabled: true, repo: { full_name: 'vidu/kho' }, installations: [] } } }))
  await page.route(/\/api\/ai-runs\//, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() === 'GET') return route.fulfill({ json: { success: true, data: current ? [current] : [] } })
    posted.push({ path: url.pathname, body: req.postDataJSON() })
    if (url.pathname.endsWith('/answer')) current = run({ status: 'QUEUED', question: null })
    else if (url.pathname.endsWith('/cancel')) current = run({ status: 'CANCELLED', question: null })
    else current = run({ id: 'r2', status: 'QUEUED', question: null, pr: {}, ci: {}, result: {} })
    return route.fulfill({ status: 201, json: { success: true, data: current } })
  })

  // một công việc của riêng test (xoá ở cuối) để không phụ thuộc backlog có sẵn
  const whId = ((await call(page, '/api/work/projects')).body?.data ?? []).find((r) => r.projectId === E2E.projectId)?.workProjectId
  expect(whId, 'dự án E2E phải có dự án Công việc').toBeTruthy()
  const issue = (await call(page, `/wh/api/projects/${whId}/issues`, { method: 'POST', body: { type: 'TASK', title: `E2E AI làm task ${Date.now()}` } })).body
  expect(issue?.id).toBeTruthy()
  try {
    await page.goto(`/project/${E2E.projectId}/work/issues/${issue.id}`)
    await expect(page.getByRole('heading', { name: 'AI làm task này' })).toBeVisible()

    const card = page.locator('article.run').first()
    await expect(card).toContainText('Cần trả lời')
    await expect(card).toContainText('#7')
    await expect(card).toContainText('Yêu cầu sửa')
    await expect(card).toContainText('9 đạt')
    await expect(card).toContainText('Đã thêm API đăng nhập')

    await page.getByLabel('Câu trả lời cho AI').fill('5 lần')
    await page.getByRole('button', { name: 'Gửi câu trả lời' }).click()
    await expect(card).toContainText('Chờ máy nhận')
    expect(posted.at(-1)).toMatchObject({ path: '/api/ai-runs/r1/answer', body: { answer: '5 lần' } })

    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Huỷ lượt chạy' }).click()
    await expect(card).toContainText('Đã huỷ')

    // giao lượt mới (nút chỉ hiện khi người xem sửa được task và task chưa xong)
    const give = page.getByRole('button', { name: 'Giao cho AI' })
    if (await give.isVisible()) {
      await give.click()
      await page.getByPlaceholder(/dùng lại component/).fill('Viết test cho API')
      await page.locator('form').getByRole('button', { name: 'Giao cho AI' }).click()
      await expect(page.locator('article.run').first()).toContainText('Chờ máy nhận')
      expect(posted.at(-1).body).toMatchObject({ instructions: 'Viết test cho API' })
    }

    // tab tổng hợp
    await page.goto(`/project/${E2E.projectId}/work/runs`)
    await expect(page.getByRole('heading', { name: 'AI chạy task' })).toBeVisible()
    await expect(page.locator('table')).toContainText('E2E-1')
  } finally {
    await call(page, `/wh/api/issues/${issue.id}`, { method: 'DELETE' })
  }
})

test('Kiểm thử: độ phủ use case và kết quả CI hiển thị được', async ({ page }) => {
  await signIn(page)
  await page.goto(`/project/${E2E.projectId}/work/testing`)
  await expect(page.getByRole('heading', { name: 'Độ phủ test theo use case' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kết quả CI' })).toBeVisible()
  await page.getByRole('button', { name: 'Xem hướng dẫn' }).click()
  await expect(page.getByText(/mã test case của dự án/)).toBeVisible()
})
