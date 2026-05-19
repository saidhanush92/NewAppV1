/**
 * settings — E2E spec
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

test.describe("settings", () => {
  test("unauthenticated /settings redirects to /login", async ({ page }, testInfo) => {
    await page.goto("/settings");

    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, `settings-redirect-login-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test("toggle topic, save, reload persists state", async ({ page }) => {
    const { userId } = await loginAs(page);
    // Seed with topic=tech so we know initial state
    await seedFeed(userId, "tech");
    try {
      await page.goto("/settings");
      await expect(page.locator('[data-testid="settings-topics"]')).toBeVisible();

      // Toggle "business" ON (initial is just ["tech"])
      const businessChip = page.locator('[data-testid="settings-topic-business"]');
      await expect(businessChip).toHaveAttribute("aria-pressed", "false");
      await businessChip.click();
      await expect(businessChip).toHaveAttribute("aria-pressed", "true");

      await page.locator('[data-testid="settings-save"]').click();
      await expect(page.locator('[data-testid="settings-toast-success"]')).toBeVisible();

      // Reload — selection should persist
      await page.reload();
      await expect(page.locator('[data-testid="settings-topics"]')).toBeVisible();
      await expect(
        page.locator('[data-testid="settings-topic-business"]')
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator('[data-testid="settings-topic-tech"]')
      ).toHaveAttribute("aria-pressed", "true");
    } finally {
      await clearFeedFor(userId);
    }
  });
});
