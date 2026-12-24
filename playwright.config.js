import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
// Address the app is given as its Supabase in the cloud tests: requests to it are answered
// by tests/support/fake-supabase.js (sign-in) and by PostgREST (the data).
export const TEST_API = 'http://localhost:9999';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    viewport: { width: 420, height: 860 },
    trace: 'off',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 420, height: 860 } } },
  ],
  webServer: {
    command: `node tests/support/server.mjs . ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { TEST_API },
    reuseExistingServer: !process.env.CI,
  },
});
