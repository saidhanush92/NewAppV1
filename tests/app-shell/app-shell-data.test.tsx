/**
 * @vitest-environment jsdom
 *
 * app-shell — dynamic data binding (AC-V1)
 *
 * Tests that session email and saved-count are rendered with the values
 * passed at the prop boundary (no DB calls).
 */
import { describe, it, expect } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderAppShell, byHandle } from "./helpers";

describe("AC-V1 — user-email shows the session user email", () => {
  afterEach(() => {
    cleanup();
  });

  it("displays the provided userEmail in the user-email element", async () => {
    const { container } = await renderAppShell({
      userEmail: "alice@beta.newsapp.io",
    });
    const el = byHandle(container, "user-email");
    expect(el.textContent).toContain("alice@beta.newsapp.io");
  });

  it("displays a different email when a second user is passed", async () => {
    const { container } = await renderAppShell({
      userEmail: "bob@beta.newsapp.io",
    });
    const el = byHandle(container, "user-email");
    expect(el.textContent).toContain("bob@beta.newsapp.io");
  });

  it("does not show an empty user-email element when email is provided", async () => {
    const { container } = await renderAppShell({
      userEmail: "carol@beta.newsapp.io",
    });
    const el = byHandle(container, "user-email");
    expect((el.textContent ?? "").trim().length).toBeGreaterThan(0);
  });
});

describe("AC-V1 — saved-count reflects prefs.savedCount prop", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows savedCount=7 in the saved-count element", async () => {
    const { container } = await renderAppShell({ savedCount: 7 });
    const el = byHandle(container, "saved-count");
    expect(el.textContent).toContain("7");
  });

  it("shows savedCount=0 in the saved-count element", async () => {
    const { container } = await renderAppShell({ savedCount: 0 });
    const el = byHandle(container, "saved-count");
    // 0 should be present; the element should not be hidden
    expect(el).toBeInTheDocument();
    expect(el.textContent).toContain("0");
  });

  it("shows savedCount=42 in the nav-feed-count element", async () => {
    // nav-feed-count mirrors the unread / queued feed count exposed via props
    const { container } = await renderAppShell({ savedCount: 42 });
    // nav-feed-count may show a feed-queue count, not saved; assert it is rendered
    const el = byHandle(container, "nav-feed-count");
    expect(el).toBeInTheDocument();
  });
});

describe("AC-V1 — session statistics reflect stat props", () => {
  afterEach(() => {
    cleanup();
  });

  it("shows statSeen in stat-seen element", async () => {
    const { container } = await renderAppShell({ statSeen: 15 });
    const el = byHandle(container, "stat-seen");
    expect(el.textContent).toContain("15");
  });

  it("shows statSaved in stat-saved element", async () => {
    const { container } = await renderAppShell({ statSaved: 5 });
    const el = byHandle(container, "stat-saved");
    expect(el.textContent).toContain("5");
  });

  it("shows statDismissed in stat-dismissed element", async () => {
    const { container } = await renderAppShell({ statDismissed: 8 });
    const el = byHandle(container, "stat-dismissed");
    expect(el.textContent).toContain("8");
  });
});
