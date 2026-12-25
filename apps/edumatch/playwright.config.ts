import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { refusedCookies } from './e2e/refuse-cookies';

export default defineConfig({
  testDir: './e2e',
  // Authenticates a demo student + tutor once via the real Hub sign-in form
  // and writes their session cookies to e2e/.auth/*.json — see
  // e2e/global-setup.ts for why this can't just be seed data.
  globalSetup: require.resolve('./e2e/global-setup.ts'),
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: 'html',
  use: {
    // EduMatch runs on 3009 (see CLAUDE.md's app-port table); this pointed
    // at 3000 (apps/web) before, so no spec in this suite could ever have
    // actually run against this app.
    baseURL: process.env.PLAYWRIGHT_TEST_BASE_URL || 'http://localhost:3009',
    storageState: { cookies: [refusedCookies], origins: [] },
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Mobile Safari',
      use: { ...devices['iPhone 12'] },
    },
  ],
  // Two servers: EduMatch itself, and Hub — global-setup logs in through
  // Hub's real sign-in form (session cookies are shared across localhost
  // ports, see e2e/global-setup.ts), so Hub has to be up before setup runs.
  webServer: [
    {
      command: 'npm run dev',
      url: 'http://localhost:3009',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npm run dev',
      cwd: path.resolve(__dirname, '../hub'),
      url: 'http://localhost:3001',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
