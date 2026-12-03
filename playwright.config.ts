import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command:
      'node scripts/prepare-e2e-database.mjs && pnpm --filter @vinexa/api db:push && pnpm --filter @vinexa/api db:seed && pnpm dev',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    env: {
      NODE_ENV: 'development',
      PORT: '3000',
      DATABASE_URL: 'file:../e2e.db',
      JWT_SECRET:
        '6a8f4c2d9e1b7a5f3c0d8e6b4a2f9c1d7e5b3a0c8f6d4e2b9a1c7f5d3e0b8a6c',
      PHOTO_ENCRYPTION_KEY:
        'cdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcdcd',
      REPORT_SIGNING_KEY:
        'efefefefefefefefefefefefefefefefefefefefefefefefefefefefefefefef',
      CORS_ORIGINS: 'http://127.0.0.1:5173',
      MOCK_OIDC_CODE: 'e2e-only-mock-oidc-code',
      DEMO_RMP_PASSWORD: 'e2e-only-rmp-password-2026',
      DEMO_ADMIN_PASSWORD: 'e2e-only-admin-password-2026',
    },
    timeout: 120_000,
  },
});
