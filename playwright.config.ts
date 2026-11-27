import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './live',
  outputDir: 'test-results/live',
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 210_000,
  expect: { timeout: 25_000 },
  reporter: [
    ['list'], ['html', { open: 'never', outputFolder: 'playwright-report/live' }],
    ['json', { outputFile: 'test-results/live.json' }]
  ],
  use: {
    browserName: 'chromium', locale: 'en-NZ', timezoneId: 'Pacific/Auckland',
    channel: process.env.BROWSER_CHANNEL || undefined,
    navigationTimeout: 55_000, actionTimeout: 25_000, serviceWorkers: 'block',
    proxy: process.env.QA_BROWSER_PROXY ? { server: process.env.QA_BROWSER_PROXY } : undefined,
    trace: 'off', screenshot: 'off', video: 'off'
  },
  projects: [
    { name: 'live-desktop', testMatch: 'records.spec.ts', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'live-mobile', testMatch: 'mobile.spec.ts', use: {
      viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
    } }
  ]
});
