import { defineConfig, devices } from '@playwright/test';

const PORT = 4300;

/**
 * End-to-end tests against a local Supabase (`supabase start`) and the `e2e` build of the
 * application. See docs/DEPLOYMENT.md → End-to-end tests.
 */
export default defineConfig({
  testDir: './e2e',
  // One journey, in order, on one database.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env['CI'] ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    locale: 'pt-PT',
    timezoneId: 'Africa/Maputo',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx ng serve --configuration e2e --host 127.0.0.1 --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: !process.env['CI'],
    timeout: 180_000,
  },
});
