import { expect, test } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL;

test.skip(
  !baseURL,
  "Set E2E_BASE_URL (e.g. http://localhost:3000) to run the e2e smoke test.",
);

test("loads the app shell", async ({ page }) => {
  const response = await page.goto(baseURL!, { waitUntil: "domcontentloaded" });

  expect(response?.ok()).toBeTruthy();
  await expect(page.locator("body")).toBeVisible();
});
