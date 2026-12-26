import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:' + (process.env.THESAURUS_CANDIDATE === '1' ? 8125 : process.env.THESAURUS_RATIFIED_TEST === '1' ? 8124 : 8123);

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.mjs',
  timeout: 60_000,
  // WebKit workers share CPU on CI when loading the full academic bank.
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  use: {
    browserName: 'webkit',
    baseURL,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'iPad', use: { viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'escritorio', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'iPhone', testMatch: ['**/teaching-tools.spec.mjs', '**/scrinium-phase-one.spec.mjs', '**/scrinium-phase-two.spec.mjs', '**/ratified-candidate.spec.mjs', '**/ratified-planner.spec.mjs', '**/bank-selectividad.spec.mjs', '**/latin-context.spec.mjs', '**/exam-options.spec.mjs', '**/lexical-history.spec.mjs', '**/notebook-editor.spec.mjs', '**/pau-national-import.spec.mjs', '**/teacher-txt.spec.mjs', '**/pau-national-seed.spec.mjs', '**/workspace-restore.spec.mjs'], use: { ...devices['iPhone 13'] } }
  ],
  webServer: {
    command: 'node scripts/serve.mjs',
    url: baseURL + '/ThesaurusScriptorumLatinorum/',
    reuseExistingServer: !process.env.CI
  }
});
