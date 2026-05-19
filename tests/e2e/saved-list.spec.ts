/**
 * saved list — E2E spec
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

test.describe("saved list", () => {
  test("unauthenticated /saved redirects to /login", async ({ page }, testInfo) => {
    await page.goto("/saved");

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, `saved-redirect-login-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test("save article from feed appears in /saved list", async ({ page }) => {
    const { userId } = await loginAs(page);
    await seedFeed(userId);
    try {
      await page.goto("/feed");
      await expect(page.locator('[data-testid="swipe-deck"]')).toBeVisible();
      const savedHeadline = await page
        .locator('[data-testid="card-headline"]')
        .first()
        .innerText();
      // Wait for the server action POST to complete before navigating.
      const savePromise = page.waitForResponse(
        (res) => res.request().method() === "POST" && res.status() === 200,
        { timeout: 10000 }
      );
      await page.locator('[data-testid="btn-save"]').click();
      await savePromise;

      await page.goto("/saved");
      await expect(page.locator('[data-testid="saved-list"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="saved-list"]').getByText(savedHeadline)
      ).toBeVisible();
    } finally {
      await clearFeedFor(userId);
    }
  });
});
