import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

if (existsSync('.env')) process.loadEnvFile('.env');

const API_PORT = 4100;
const WEB_PORT = 3100;
const channel = process.env.PLAYWRIGHT_CHANNEL;

/** Runs the built apps against TEST_DATABASE_URL, on ports of their own. */
export default defineConfig({
  testDir: 'e2e',
  // The tests share one match in one database.
  workers: 1,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    // Set PLAYWRIGHT_CHANNEL=chrome to use an installed Chrome instead of Playwright's own.
    ...(channel && { channel }),
  },
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 7'] },
  ],
  webServer: [
    {
      command: 'npm run start:api',
      url: `http://localhost:${API_PORT}/api/health`,
      env: {
        NODE_ENV: 'production',
        PORT: String(API_PORT),
        DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
        JWT_SECRET: 'e2e-only-secret-that-is-long-enough-to-pass',
        CORS_ORIGINS: `http://localhost:${WEB_PORT}`,
        LOG_LEVEL: 'warn',
        // The tests bowl each ball themselves, so they know exactly what to expect.
        SIMULATOR_ENABLED: 'false',
      },
    },
    {
      command: `npm run start -w @krikbuzz/web -- --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}` },
    },
  ],
});
