import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL, E2E_CORE_PORT, E2E_CORE_URL, E2E_PICTURE_ORIGIN, E2E_PORT, E2E_SERVER_ENV } from "./tests/e2e/fixtures/env";

/**
 * Browser tests for the riskiest flows (spec, Testing Decisions boundary 3):
 * the panel runs as a production build, the SkyNotify API is mocked at the
 * network layer, and sessions are minted rather than signed in. Run with
 * `yarn test:e2e`; the first run builds the panel.
 */
export default defineConfig({
  testDir: "./tests/e2e",
  // Who has what in the admin panel; the site's is menu-roles.spec.ts
  testIgnore: "panel-roles.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: E2E_BASE_URL,
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node .yarn/releases/yarn-4.14.1.cjs build && node .yarn/releases/yarn-4.14.1.cjs start --port ${E2E_PORT}`,
      url: `${E2E_BASE_URL}/login`,
      env: E2E_SERVER_ENV,
      reuseExistingServer: !process.env.CI,
      timeout: 300_000,
    },
    {
      // core's GET /v1/users/me/shell, asked by the panel's server (src/lib/shell-apps.ts).
      command: `node tests/e2e/fixtures/fake-core.mjs ${E2E_CORE_PORT} ${E2E_PICTURE_ORIGIN}`,
      url: `${E2E_CORE_URL}/healthz`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
