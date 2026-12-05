import { defineConfig, devices } from '@playwright/test'

// E2E chạy trên stack dev đang chạy (ForgeBridge/scripts/dev-all.sh start): SmartSpec + WorkHub + ForgeBridge cần cùng
// lúc, nên test không tự khởi động server. Dùng một tài khoản và dự án có sẵn để không làm bẩn dữ liệu dev:
//   E2E_EMAIL=... E2E_PASSWORD=... E2E_PROJECT_ID=<id dự án SmartSpec đã có phần Công việc> npm run e2e
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    actionTimeout: 15_000,
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:5174',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'vi-VN',
  },
  projects: [{ name: 'chrome', use: { ...devices['Desktop Chrome'], channel: process.env.CI ? undefined : 'chrome' } }],
})
