/**
 * Playwright auth helper.
 * Uses the test-only bypass route /api/test/login (gated by E2E_TEST_BYPASS=true).
 */
import { expect, type Page } from "@playwright/test";

export const DEFAULT_TEST_EMAIL = "e2e-user@test.local";

export async function loginAs(
  page: Page,
  email: string = DEFAULT_TEST_EMAIL
): Promise<{ userId: string }> {
  const res = await page.request.post("/api/test/login", {
    data: { email },
  });
  expect(res.status(), `login bypass returned ${res.status()}`).toBe(200);
  const json = (await res.json()) as { ok: boolean; userId: string };
  expect(json.ok).toBe(true);
  expect(json.userId).toBeTruthy();

  // Sanity check: cookie should be on the context for localhost:3000.
  const cookies = await page.context().cookies();
  expect(cookies.find((c) => c.name === "session")).toBeTruthy();

  return { userId: json.userId };
}
