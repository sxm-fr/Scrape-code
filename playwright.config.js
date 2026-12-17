import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3001',
    headless: true,
    acceptDownloads: true,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'backend/.venv/bin/python tests/e2e/e2e_backend.py',
      url: 'http://127.0.0.1:8001/health',
      reuseExistingServer: false,
      timeout: 30_000,
    },
    {
      command: 'VITE_PORT=3001 VITE_API_TARGET=http://127.0.0.1:8001 npm run dev',
      url: 'http://127.0.0.1:3001/',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
