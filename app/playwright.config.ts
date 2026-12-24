import { defineConfig } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * E2E tests run against the production web build (`vite preview`) with the
 * mock API (`api-mock/`) on :8787. The app's API base for port 4173 is relative
 * (proxied to :8787), matching the mobile-web deployment model.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    viewport: { width: 393, height: 852 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
    colorScheme: 'dark',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'node src/server.mjs',
      cwd: path.resolve(here, '../api-mock'),
      url: 'http://127.0.0.1:8787/health',
      reuseExistingServer: true,
      env: {
        HOST: '127.0.0.1',
        PORT: '8787',
        PERSIST: '0',
        ENABLE_TEST_RESET: '1',
      },
    },
    {
      command: 'npx vite preview --port 4173 --strictPort --host 127.0.0.1',
      cwd: here,
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: true,
    },
  ],
});
