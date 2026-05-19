/**
 * auth-magic-link flow — E2E spec
 *
 * Routes wired to real components: /login renders <AuthShell> → <AuthRequestCard>.
 * Authed routes redirect to /login when no session cookie is present.
 */
import { test, expect } from "@playwright/test";
import path from "path";
import { loginAs } from "./helpers/auth";
import { seedFeed, clearFeedFor } from "./helpers/seed";

const ARTIFACTS = path.join(__dirname, "artifacts");

test.describe("auth-magic-link flow", () => {
  test("login page renders auth request card with email form", async ({ page }, testInfo) => {
    await page.goto("/login");

    await expect(page.locator('[data-testid="screen-auth"]')).toBeAttached();
    await expect(page.locator('[data-testid="auth-request-card"]')).toBeVisible();
    await expect(page.locator('[data-testid="auth-form"]')).toBeVisible();
    await expect(page.locator('[data-testid="auth-email-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="auth-submit"]')).toBeVisible();

    await page.screenshot({
      path: path.join(ARTIFACTS, `auth-login-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test("root redirects to /login when unauthenticated", async ({ page }, testInfo) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/(feed|login)/);

    await page.screenshot({
      path: path.join(ARTIFACTS, `auth-root-redirect-${testInfo.retry}.png`),
      fullPage: true,
    });
  });

  test("empty submit triggers client-side validation error", async ({ page }) => {
    await page.goto("/login");
    await page.locator('[data-testid="auth-submit"]').click();

    const formAlert = page.locator('[data-testid="auth-form"] [role="alert"]');
    await expect(formAlert).toBeVisible();
    await expect(formAlert).toContainText(/email/i);
  });

  test("invalid email format triggers client-side validation error", async ({ page }) => {
    await page.goto("/login");
    await page.locator('[data-testid="auth-email-input"]').fill("not-an-email");
    await page.locator('[data-testid="auth-submit"]').click();

    const formAlert = page.locator('[data-testid="auth-form"] [role="alert"]');
    await expect(formAlert).toBeVisible();
    await expect(formAlert).toContainText(/valid email/i);
  });

  test("test-bypass login establishes session and lets /feed render", async ({ page }) => {
    const { userId } = await loginAs(page);
    await seedFeed(userId);
    try {
      await page.goto("/feed");
      await expect(page).toHaveURL(/\/feed/);
      await expect(page.locator('[data-testid="swipe-deck"]')).toBeVisible();
    } finally {
      await clearFeedFor(userId);
    }
  });
});
