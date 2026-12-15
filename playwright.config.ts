import { defineConfig } from '@playwright/test';
import { assertTestDatabase } from './tests/helpers/database';

assertTestDatabase();

const baseURL = 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  use: { baseURL, browserName: 'chromium' },
  webServer: {
    command: 'npm start -- --hostname 127.0.0.1 --port 3100',
    url: baseURL + '/login',
  },
});
