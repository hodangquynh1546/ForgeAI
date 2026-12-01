import { expect, test } from '@playwright/test'
import { configured, E2E, signIn } from './support'

// Cổng 3 – AI lập kế hoạch. Câu trả lời của Claude được giả lập (page.route) để test không tốn credit và chạy ổn định;
// phần áp dụng gọi Lõi + module Công việc thật. Test tự dọn: xoá task đã tạo, huỷ sprint đã tạo.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

/** Gọi module Công việc bằng token Lõi của phiên đang đăng nhập (module Công việc nhận token Lõi). */
const work = (page, path, init = {}) =>
  page.evaluate(
    async ({ path, init }) => {
      const res = await fetch(`/wh${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('accessToken')}` },
      })
      return res.status === 204 ? null : res.json().catch(() => null)
    },
    { path, init },
  )

async function deleteIssueDeep(page, id) {
  const detail = await work(page, `/api/issues/${id}`)
  for (const c of detail?.children ?? []) await work(page, `/api/issues/${c.id}`, { method: 'DELETE' })
  await work(page, `/api/issues/${id}`, { method: 'DELETE' })
}

test('AI chia task: đề xuất, sửa, tạo task gắn use case', async ({ page }) => {
  await signIn(page)
  const stamp = Date.now()
  await page.route('**/api/ai/plan/projects/*/breakdown', async (route) => {
    const body = route.request().postDataJSON()
    await route.fulfill({
      json: {
        success: true,
        data: {
          specVersion: 'e2e',
          costUsd: 0.0123,
          skipped: [],
          items: [{
            usecaseId: body.usecaseIds[0],
            usecaseName: 'Use case thử',
            story: { title: `E2E story ${stamp}`, description: 'Mô tả', acceptanceCriteria: 'Given/When/Then', storyPoints: 3 },
            tasks: [
              { title: `E2E API ${stamp}`, description: '', area: 'BE', estimateHours: 4, acceptanceCriteria: '' },
              { title: `E2E bỏ đi ${stamp}`, description: '', area: 'FE', estimateHours: 2, acceptanceCriteria: '' },
            ],
          }],
        },
      },
    })
  })

  await page.goto(`/project/${E2E.projectId}/work/plan`)
  await expect(page.getByRole('heading', { name: 'AI chia task từ use case' })).toBeVisible()
  // chỉ chọn use case đầu tiên
  const all = page.getByLabel(/Chọn tất cả/)
  if (await all.isChecked()) await all.uncheck()
  else { await all.check(); await all.uncheck() }
  await page.locator('.pl-picks input[type=checkbox]').first().check()
  await page.getByRole('button', { name: /Đề xuất cho 1 use case/ }).click()

  // duyệt: bỏ một việc, thêm một việc, đổi điểm
  await expect(page.locator('.pl-tasks input[aria-label^="Việc con"]')).toHaveCount(2)
  await page.getByRole('button', { name: `Bỏ việc E2E bỏ đi ${stamp}` }).click()
  await page.getByRole('button', { name: '+ Thêm việc con' }).click()
  await page.getByLabel('Việc con 2').fill(`E2E thêm tay ${stamp}`)
  await page.locator('.pl-story select').selectOption('5')
  await expect(page.locator('.pl-sum')).toContainText('2 việc con')
  await expect(page.locator('.pl-sum')).toContainText('5 điểm')

  await page.getByRole('button', { name: /Tạo 1 story và 2 việc con/ }).click()
  const result = page.locator('.pl-result')
  await expect(result).toContainText('2 việc con')
  const storyLink = result.locator('a').first()
  const href = await storyLink.getAttribute('href')
  const storyId = href.split('/').pop()

  // task tạo ra gắn use case + nhãn ai
  const story = await work(page, `/api/issues/${storyId}`)
  expect(story.issue.title).toBe(`E2E story ${stamp}`)
  expect(story.issue.storyPoints).toBe(5)
  expect(story.issue.spec?.usecaseId).toBeTruthy()
  expect(story.children.map((c) => c.title).sort()).toEqual([`E2E API ${stamp}`, `E2E thêm tay ${stamp}`].sort())

  await deleteIssueDeep(page, storyId)
})

test('AI lập sprint: duyệt, đổi người làm, tạo sprint chưa bắt đầu', async ({ page }) => {
  await signIn(page)
  const stamp = Date.now()
  await page.goto(`/project/${E2E.projectId}/work`)
  await expect(page.getByRole('heading', { name: 'Thông tin dự án' })).toBeVisible()
  const projects = await page.evaluate(async () => {
    const r = await fetch('/api/work/projects', { headers: { Authorization: `Bearer ${localStorage.getItem('accessToken')}` } })
    return (await r.json()).data
  })
  const whId = projects.find((p) => p.projectId === E2E.projectId).workProjectId
  const issue = await work(page, `/api/projects/${whId}/issues`, {
    method: 'POST', body: JSON.stringify({ type: 'TASK', title: `E2E sprint việc ${stamp}`, priority: 'HIGH', storyPoints: 3 }),
  })
  const project = await work(page, `/api/projects/${whId}`)
  test.skip(project.methodology !== 'SCRUM', 'Dự án thử không theo Scrum')

  await page.route('**/api/ai/plan/projects/*/sprint', async (route) => {
    await route.fulfill({
      json: {
        success: true,
        data: {
          name: `E2E sprint ${stamp}`, goal: 'Mục tiêu thử', totalPoints: 3, capacityPoints: 2, velocity: null, costUsd: 0.002,
          risks: ['Vượt năng lực 1 điểm'], trimmed: [],
          issues: [{ id: issue.id, key: issue.key, title: issue.title, points: 3, assigneeId: null, assigneeName: null, reason: 'Ưu tiên cao' }],
        },
      },
    })
  })
  let sprintId = null
  try {
    await page.goto(`/project/${E2E.projectId}/work/plan`)
    await page.getByRole('button', { name: 'Đề xuất sprint' }).click()
    await expect(page.locator('.sp-sum')).toContainText('vượt năng lực 1 điểm')
    await expect(page.locator('.sp-notes')).toContainText('Vượt năng lực 1 điểm')
    const who = page.getByLabel(`Người làm ${issue.key}`)
    const firstMember = await who.locator('option').nth(1).getAttribute('value')
    await who.selectOption(firstMember)
    await page.getByRole('button', { name: /Tạo sprint với 1 việc/ }).click()
    const done = page.getByText(/Đã đưa 1 việc vào sprint/)
    await expect(done).toBeVisible()
    sprintId = (await page.getByRole('link', { name: /Mở sprint/ }).getAttribute('href')).split('/').pop()

    const sprint = await work(page, `/api/sprints/${sprintId}`)
    expect(sprint.status ?? sprint.sprint?.status).toBe('FUTURE')
    const after = await work(page, `/api/issues/${issue.id}`)
    expect(after.issue.sprint?.id).toBe(sprintId)
    expect(after.issue.assignee?.id).toBe(firstMember)
  } finally {
    if (sprintId) await work(page, `/api/sprints/${sprintId}/cancel`, { method: 'POST', body: JSON.stringify({}) })
    await work(page, `/api/issues/${issue.id}`, { method: 'DELETE' })
  }
})
