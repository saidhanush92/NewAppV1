import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * App shell E2E smoke tests.
 * These run against the running Next.js server (local or CI).
 * Gate 7: once app-shell is implemented these will exercise real UI.
 */
test.describe("App shell", () => {
  test("root page redirects", async ({ page }) => {
    // Act
    await page.goto("/");

    // Assert: ends up at /feed or /login (route guard depends on auth state)
    await expect(page).toHaveURL(/\/(feed|login)/);
  });

  test("login page loads", async ({ page }) => {
    // Act
    await page.goto("/login");

    // Assert: page title is set
    await expect(page).toHaveTitle(/NewsApp/);
  });

  test("login page has no critical accessibility violations", async ({ page }) => {
    // Arrange
    await page.goto("/login");

    // Act
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();

    // Assert
    expect(results.violations).toEqual([]);
  });
});
