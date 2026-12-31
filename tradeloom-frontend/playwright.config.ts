import { defineConfig, devices } from '@playwright/test';

// Screen tests (docs/design/dashboard-redesign.md → Gaps found in review, 5): every new screen
// and the component gallery, in light and dark, Swedish and English, checked with axe.
// Locally against the running dev server (or one started here) in the installed Chrome; in
// CI against a production build (the real CSP) in Playwright's Chromium.
const CI = !!process.env.CI;
const PORT = 4010;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? 'github' : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: CI ? undefined : 'chrome' } },
    { name: 'phone', use: { ...devices['Pixel 7'], channel: CI ? undefined : 'chrome' } },
  ],
  webServer: {
    command: CI ? 'npm run build && npm run start' : 'npm run dev',
    url: `http://127.0.0.1:${PORT}/dev/ui`,
    reuseExistingServer: !CI,
    timeout: 300_000,
  },
});
