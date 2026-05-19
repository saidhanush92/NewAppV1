/**
 * feed swipe interactions — E2E spec
 *
 * /feed is gated behind session. Unauthenticated visits redirect to /login.
 * SwipeDeck interactive flows require seeded DB articles + authed session.
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

test.describe("feed swipe interactions", () => {
  test("unauthenticated /feed redirects to /login", async ({ page }, testInfo) => {
    await page.goto("/feed");

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, `feed-redirect-login-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test.describe("authed swipe-deck", () => {
    let currentUserId = "";

    test.beforeEach(async ({ page }) => {
      const { userId } = await loginAs(page);
      currentUserId = userId;
      await seedFeed(userId);
      await page.goto("/feed");
      await expect(page.locator('[data-testid="swipe-deck"]')).toBeVisible();
    });

    test.afterEach(async () => {
      if (currentUserId) await clearFeedFor(currentUserId);
    });

    test("swipe-deck renders with seeded articles", async ({ page }) => {
      await expect(page.locator('[data-testid="feed-card"]').first()).toBeVisible();
      await expect(page.locator('[data-testid="card-headline"]').first()).toBeVisible();
    });

    test("btn-save advances card", async ({ page }) => {
      const firstHeadline = await page
        .locator('[data-testid="card-headline"]')
        .first()
        .innerText();
      await page.locator('[data-testid="btn-save"]').click();
      // After save, the top card should change (either next article or different headline).
      await expect(async () => {
        const nextHeadline = await page
          .locator('[data-testid="card-headline"]')
          .first()
          .innerText()
          .catch(() => "");
        expect(nextHeadline).not.toBe(firstHeadline);
      }).toPass({ timeout: 5000 });
    });

    test("btn-dismiss shows undo button within grace window", async ({ page }) => {
      await page.locator('[data-testid="btn-dismiss"]').click();
      await expect(page.locator('[data-testid="btn-undo-dismiss"]')).toBeVisible();
    });

    test("btn-undo-dismiss returns card to deck", async ({ page }) => {
      const firstHeadline = await page
        .locator('[data-testid="card-headline"]')
        .first()
        .innerText();
      await page.locator('[data-testid="btn-dismiss"]').click();
      await expect(page.locator('[data-testid="btn-undo-dismiss"]')).toBeVisible();
      await page.locator('[data-testid="btn-undo-dismiss"]').click();
      // After undo, the dismissed card should be back on top.
      await expect(async () => {
        const restored = await page
          .locator('[data-testid="card-headline"]')
          .first()
          .innerText();
        expect(restored).toBe(firstHeadline);
      }).toPass({ timeout: 5000 });
    });
  });
});
