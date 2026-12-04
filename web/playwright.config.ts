import { defineConfig } from "@playwright/test";

/**
 * Optional end-to-end smoke test.
 *
 * Playwright does not start the app: set E2E_BASE_URL to an already running
 * instance. Without it every test is skipped, so `npm run test:e2e` stays green
 * in environments that only run the backend suite.
 */
const baseURL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
});
