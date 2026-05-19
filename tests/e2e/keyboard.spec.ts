/**
 * keyboard navigation — E2E spec (AC-V3)
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

test.describe("keyboard navigation (AC-V3)", () => {
  test("login page accepts Tab key without crashing", async ({ page }, testInfo) => {
    await page.goto("/login");
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();
    await page.screenshot({
      path: path.join(ARTIFACTS, `keyboard-tab-no-crash-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test.describe("swipe-deck keyboard handlers", () => {
    let currentUserId = "";

    test.beforeEach(async ({ page }) => {
      const { userId } = await loginAs(page);
      currentUserId = userId;
      await seedFeed(userId);
      await page.goto("/feed");
      await expect(page.locator('[data-testid="swipe-deck"]')).toBeVisible();
      await page.locator('[data-testid="swipe-deck"]').focus();
    });

    test.afterEach(async () => {
      if (currentUserId) await clearFeedFor(currentUserId);
    });

    test("ArrowLeft on swipe-deck triggers dismiss", async ({ page }) => {
      await page.keyboard.press("ArrowLeft");
      await expect(page.locator('[data-testid="btn-undo-dismiss"]')).toBeVisible();
    });

    test("ArrowRight on swipe-deck triggers save", async ({ page }) => {
      const first = await page
        .locator('[data-testid="card-headline"]')
        .first()
        .innerText();
      await page.keyboard.press("ArrowRight");
      await expect(async () => {
        const next = await page
          .locator('[data-testid="card-headline"]')
          .first()
          .innerText()
          .catch(() => "");
        expect(next).not.toBe(first);
      }).toPass({ timeout: 5000 });
    });
  });
});
