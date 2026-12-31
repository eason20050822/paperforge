import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 45000,
  expect: { timeout: 8000 },
  reporter: 'list',
  use: {
    actionTimeout: 6500,
    baseURL: 'http://127.0.0.1:4193/',
    viewport: { width: 1440, height: 950 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run preview -- --port 4193 --strictPort',
    url: 'http://127.0.0.1:4193/',
    reuseExistingServer: false,
    timeout: 30000,
  },
})
