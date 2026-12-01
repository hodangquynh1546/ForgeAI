import { expect, test } from '@playwright/test'
import { call, configured, signIn, until, withTempProject } from './support'

// Cổng 5 – vòng đời trên một dự án thử riêng (vào thùng rác khi xong): use case chốt phiên bản → "Tạo story" ở tab Theo
//  use case → sprint có việc đã xong → tạo bản phát hành (ghi chú tự sinh) → sửa → phát hành; CI khác báo một lần deploy bằng khoá
//  dự án; bản deploy gửi lỗi (cùng nhóm khi chỉ khác số) → Tạo Bug → Đã sửa → gặp lại thì mở lại.
test.skip(!configured, 'Cần E2E_EMAIL, E2E_PASSWORD, E2E_PROJECT_ID')

const API = process.env.E2E_API_URL ?? 'http://localhost:8000'

test('Vòng đời: đặc tả → story → sprint → phát hành → deploy → lỗi bản deploy thành Bug', async ({ page, request }) => {
  test.setTimeout(180_000)
  await signIn(page)
  const stamp = Date.now()
  await withTempProject(page, 'phát hành', async ({ pid, whId }) => {
    // đặc tả: hai use case, chốt phiên bản
    const versions = (await call(page, `/api/versions/project/${pid}`)).body.data
    const uc = (name, goal) => ({ name, description: name, actor: 'Khách', goal, main_flow: [{ step: 1, actor: 'Khách', action: name, expected_result: 'xong' }] })
    const v1 = (await call(page, `/api/import/versions/${versions[0]._id}/usecases`, { method: 'POST', body: { usecases: [uc(`Đăng nhập ${stamp}`, 'Vào'), uc(`Thanh toán ${stamp}`, 'Trả tiền')] } })).body.data.versionId
    expect((await call(page, `/api/versions/${v1}/approve`, { method: 'POST', body: { changeType: 'minor' } })).status).toBe(200)

    // tab Theo use case: tạo story cho use case chưa có task (không cần AI)
    await page.goto(`/project/${pid}/work/usecases`)
    await page.getByRole('button', { name: /Tạo story cho 2 use case/ }).click()
    await expect(page.getByText(/Đã tạo 2 story/)).toBeVisible()
    const stories = await until(async () => {
      const items = (await call(page, `/wh/api/projects/${whId}/issues?type=USER_STORY`)).body?.items ?? []
      return items.length === 2 ? items : null
    }, 'story của use case')
    expect(stories.every((i) => i.spec?.usecaseId && i.spec?.specVersion)).toBe(true)

    // một sprint: hai story + một bug, tất cả đã xong
    const today = new Date().toISOString().slice(0, 10)
    const sprint = (await call(page, `/wh/api/projects/${whId}/sprints`, { method: 'POST', body: { name: `Sprint E2E ${stamp}`, startDate: today, endDate: today } })).body
    expect(sprint?.id, JSON.stringify(sprint)).toBeTruthy()
    const bug = (await call(page, `/wh/api/projects/${whId}/issues`, { method: 'POST', body: { type: 'BUG', title: `Sửa tính tổng ${stamp}` } })).body
    const ids = [...stories.map((i) => i.id), bug.id]
    const added = await call(page, `/wh/api/sprints/${sprint.id}/issues`, { method: 'POST', body: { issueIds: ids, includeChildren: false } })
    expect(added.status, JSON.stringify(added.body)).toBeLessThan(300)
    for (const id of ids) expect((await call(page, `/wh/api/issues/${id}/status`, { method: 'PUT', body: { status: 'DONE' } })).status).toBe(200)

    // tạo bản phát hành từ giao diện
    await page.goto(`/project/${pid}/work/releases`)
    const select = page.getByLabel('Sprint')
    await expect(select.locator('option', { hasText: `Sprint E2E ${stamp}` })).toHaveCount(1)
    await select.selectOption(sprint.id)
    await page.getByRole('button', { name: 'Tạo bản phát hành' }).click()
    await expect(page.getByRole('heading', { name: 'Phiên bản 0.1.0' })).toBeVisible()
    await expect(page.locator('.wk-md').getByText(`Đăng nhập ${stamp}`).first()).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Use case đáp ứng' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sửa lỗi' })).toBeVisible()

    // sửa ghi chú rồi phát hành (dự án thử không có kho GitHub: không tạo tag)
    await page.getByRole('button', { name: 'Sửa ghi chú' }).click()
    const notes = page.getByLabel('Ghi chú phát hành')
    await notes.fill(`${await notes.inputValue()}\nGhi chú thêm ${stamp}`)
    await page.getByRole('button', { name: 'Lưu' }).click()
    await expect(page.getByText(`Ghi chú thêm ${stamp}`)).toBeVisible()
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Phát hành', exact: true }).click()
    await expect(page.locator('.rl-item').first().getByText('Đã phát hành')).toBeVisible()

    // khoá dự án (chủ dự án thấy)
    const settings = (await call(page, `/api/deploy/projects/${pid}/settings`)).body.data
    expect(settings.ingest_key).toMatch(/^fik_/)
    const key = { 'X-ForgeAI-Key': settings.ingest_key }

    // deploy qua GitHub khi chưa liên kết kho → báo rõ
    const noRepo = await call(page, `/api/deploy/projects/${pid}/deployments`, { method: 'POST', body: { environment: 'preview' } })
    expect(noRepo.status).toBe(409)
    expect(noRepo.body.code).toBe('REPO_NOT_LINKED')

    // CI khác báo một lần deploy thành công
    const rep = await request.post(`${API}/api/deploy/ingest/deployments`, { headers: key, data: { environment: 'staging', ref: 'main', status: 'SUCCESS', url: 'https://staging.example.com', version: '0.1.0' } })
    expect(rep.status()).toBe(201)
    expect((await request.post(`${API}/api/deploy/ingest/deployments`, { headers: { 'X-ForgeAI-Key': 'fik_sai' }, data: { status: 'SUCCESS' } })).status()).toBe(401)
    await page.goto(`/project/${pid}/work/deploys`)
    const row = page.locator('tr', { hasText: 'staging' })
    await expect(row.getByText('Thành công')).toBeVisible()
    await expect(row.getByText('Bản 0.1.0')).toBeVisible()
    await expect(row.getByRole('link', { name: 'Mở bản deploy' })).toHaveAttribute('href', 'https://staging.example.com')

    // bản deploy gửi lỗi: hai lỗi chỉ khác số → một nhóm, 2 lần
    const err = (n) => ({ message: `Order ${n} not found ${stamp}`.replace(String(stamp), 'X'), type: 'Error', stack: `Error: Order ${n}\n    at load (https://staging.example.com/assets/index-${n}abcdef.js:1:${n})`, environment: 'staging', release: '0.1.0', url: 'https://staging.example.com/orders' })
    expect((await request.post(`${API}/api/deploy/ingest/errors`, { headers: key, data: err(17) })).status()).toBe(202)
    expect((await request.post(`${API}/api/deploy/ingest/errors?key=${settings.ingest_key}`, { data: { errors: [err(902), { message: '' }] } })).status()).toBe(202)
    await page.goto(`/project/${pid}/work/errors`)
    const item = page.locator('.er-item', { hasText: 'Order 17 not found' })
    await expect(item).toHaveCount(1)
    await expect(item.getByText(/2 lần/)).toBeVisible()

    await item.getByRole('button', { name: 'Tạo Bug' }).click()
    await expect(item.getByRole('link', { name: /-\d+$/ })).toBeVisible()
    const bugs = (await call(page, `/wh/api/projects/${whId}/issues?type=BUG&label=deploy-error`)).body.items
    expect(bugs).toHaveLength(1)
    expect(bugs[0].title).toContain('Order 17 not found')

    // đánh dấu đã sửa → gặp lại thì mở lại (không tạo Bug trùng)
    await item.getByRole('button', { name: 'Đã sửa' }).click()
    await expect(page.locator('.er-item', { hasText: 'Order 17 not found' })).toHaveCount(0)
    await request.post(`${API}/api/deploy/ingest/errors`, { headers: key, data: err(5) })
    await until(async () => ((await call(page, `/api/deploy/projects/${pid}/errors?status=OPEN`)).body.data ?? []).some((g) => g.count === 3), 'lỗi mở lại')
    expect(((await call(page, `/wh/api/projects/${whId}/issues?type=BUG&label=deploy-error`)).body.items)).toHaveLength(1)
  })
})
