import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/pwa-upgrade.browser.mjs',
  timeout: 90000,
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'Chromium escritorio', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    { name: 'WebKit móvil', use: { ...devices['iPhone 13'], browserName: 'webkit' } }
  ]
});
