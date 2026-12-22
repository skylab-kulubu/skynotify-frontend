import { defineConfig, devices } from '@playwright/test';

/** The built module in the test panel. No server: the tests answer the page's requests from the built files. */
export default defineConfig({
  testDir: './test',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? 'github' : 'list',
  outputDir: 'dist-test/results',
  use: { ...devices['Desktop Chrome'], baseURL: 'https://panel.test', locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
});
