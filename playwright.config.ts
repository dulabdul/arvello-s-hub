import { defineConfig } from '@playwright/test';
import { assertTestDatabase } from './tests/helpers/database';

assertTestDatabase();

const baseURL = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL, browserName: 'chromium' },
  // This test compares totals of the whole database, so nothing else may record money while it runs.
  projects: [
    { name: 'features', testIgnore: /lifecycle/ },
    { name: 'totals', testMatch: /lifecycle/, dependencies: ['features'] },
  ],
  webServer: {
    command: 'npm start -- --hostname 127.0.0.1 --port 3100',
    url: baseURL + '/login',
  },
});
