import { defineConfig, devices } from '@playwright/test';
import { API_PORT, APP_ORIGIN, APP_PORT } from './ports';

const inCi = Boolean(process.env['CI']);

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: inCi,
  // A test that passes only on a second try is a bug to find, not to hide.
  retries: 0,
  reporter: inCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: APP_ORIGIN, trace: 'retain-on-failure', locale: 'en-GB' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
  ],
  webServer: [
    {
      command: 'tsx start-server.ts',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
    },
    {
      command: `pnpm --filter @folio/web exec vite preview --port ${APP_PORT}`,
      env: { API_ADDRESS: `http://127.0.0.1:${API_PORT}` },
      url: APP_ORIGIN,
    },
  ],
});
