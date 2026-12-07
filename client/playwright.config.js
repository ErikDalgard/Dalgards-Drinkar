import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './test/browser',
  globalTimeout: process.env.CI ? 180_000 : undefined,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 4 : undefined,
  use: { baseURL: 'http://127.0.0.1:4173', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'node test/server.js', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
});
