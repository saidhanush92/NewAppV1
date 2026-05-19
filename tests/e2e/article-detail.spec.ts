/**
 * article detail — E2E spec
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

const STUB_ARTICLE_ID = "00000000-0000-0000-0000-000000000001";

test.describe("article detail", () => {
  test("unauthenticated /article/<id> redirects to /login", async ({ page }, testInfo) => {
    await page.goto(`/article/${STUB_ARTICLE_ID}`);

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, `article-detail-redirect-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test("click btn-open on feed card navigates to /article/<id>", async ({ page }) => {
    const { userId } = await loginAs(page);
    await seedFeed(userId);
    try {
      await page.goto("/feed");
      await expect(page.locator('[data-testid="swipe-deck"]')).toBeVisible();
      await page.locator('[data-testid="btn-open"]').click();
      await expect(page).toHaveURL(/\/article\/[0-9a-f-]+/i);
    } finally {
      await clearFeedFor(userId);
    }
  });
});
