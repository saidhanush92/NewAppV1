/**
 * @vitest-environment jsdom
 *
 * app-shell — data-handle presence (AC-V1, AC-V4)
 *
 * G7A integration tests: render the real AppShell component and assert
 * every required data-handle attribute is present in the DOM.
 * These tests MUST fail until the AppShell implementation is written.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderAppShell, byHandle } from "./helpers";

const REQUIRED_HANDLES = [
  "app-root",
  "left-rail",
  "masthead",
  "masthead-date",
  "masthead-position",
  "mobile-tabbar",
  "tab-feed",
  "tab-saved",
  "tab-settings",
  "rail-nav",
  "nav-feed",
  "nav-saved",
  "nav-settings",
  "nav-feed-count",
  "saved-count",
  "rail-session",
  "user-email",
  "stat-seen",
  "stat-saved",
  "stat-dismissed",
  "brand",
] as const;

describe("AC-V1 — AppShell renders without errors and mounts all required data-handle attributes", () => {
  let container: HTMLElement;

  beforeEach(async () => {
    const result = await renderAppShell({
      userEmail: "user@newsapp.test",
      savedCount: 3,
      statSeen: 10,
      statSaved: 3,
      statDismissed: 2,
    });
    container = result.container;
  });

  afterEach(() => {
    cleanup();
  });

  it.each(REQUIRED_HANDLES)(
    'renders data-handle="%s" in the DOM',
    (handle) => {
      // byHandle throws when absent — that is the failing assertion in RED phase
      const el = byHandle(container, handle);
      expect(el).toBeInTheDocument();
    }
  );

  it("renders the app-root as the topmost shell wrapper", async () => {
    const root = byHandle(container, "app-root");
    // app-root must be an ancestor of left-rail and masthead
    const leftRail = byHandle(container, "left-rail");
    const masthead = byHandle(container, "masthead");
    expect(root.contains(leftRail)).toBe(true);
    expect(root.contains(masthead)).toBe(true);
  });

  it("renders mobile-tabbar as a sibling or child of app-root", async () => {
    const root = byHandle(container, "app-root");
    const tabbar = byHandle(container, "mobile-tabbar");
    // tabbar must be within app-root's subtree (or app-root itself)
    expect(root.contains(tabbar) || tabbar.contains(root)).toBeTruthy();
  });

  it("renders rail-session inside left-rail", async () => {
    const leftRail = byHandle(container, "left-rail");
    const railSession = leftRail.querySelector('[data-handle="rail-session"]');
    expect(railSession).not.toBeNull();
  });

  it("renders rail-nav inside left-rail", async () => {
    const leftRail = byHandle(container, "left-rail");
    const railNav = leftRail.querySelector('[data-handle="rail-nav"]');
    expect(railNav).not.toBeNull();
  });
});

describe("AC-V1 — AppShell chrome structural integrity", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders brand element inside masthead", async () => {
    const { container } = await renderAppShell();
    const masthead = byHandle(container, "masthead");
    const brand = masthead.querySelector('[data-handle="brand"]');
    expect(brand).not.toBeNull();
  });

  it("renders masthead-date and masthead-position inside masthead", async () => {
    const { container } = await renderAppShell();
    const masthead = byHandle(container, "masthead");
    expect(masthead.querySelector('[data-handle="masthead-date"]')).not.toBeNull();
    expect(masthead.querySelector('[data-handle="masthead-position"]')).not.toBeNull();
  });

  it("renders nav-feed, nav-saved, nav-settings inside rail-nav", async () => {
    const { container } = await renderAppShell();
    const railNav = byHandle(container, "rail-nav");
    expect(railNav.querySelector('[data-handle="nav-feed"]')).not.toBeNull();
    expect(railNav.querySelector('[data-handle="nav-saved"]')).not.toBeNull();
    expect(railNav.querySelector('[data-handle="nav-settings"]')).not.toBeNull();
  });

  it("renders tab-feed, tab-saved, tab-settings inside mobile-tabbar", async () => {
    const { container } = await renderAppShell();
    const tabbar = byHandle(container, "mobile-tabbar");
    expect(tabbar.querySelector('[data-handle="tab-feed"]')).not.toBeNull();
    expect(tabbar.querySelector('[data-handle="tab-saved"]')).not.toBeNull();
    expect(tabbar.querySelector('[data-handle="tab-settings"]')).not.toBeNull();
  });

  it("renders stat-seen, stat-saved, stat-dismissed inside rail-session", async () => {
    const { container } = await renderAppShell();
    const railSession = byHandle(container, "rail-session");
    expect(railSession.querySelector('[data-handle="stat-seen"]')).not.toBeNull();
    expect(railSession.querySelector('[data-handle="stat-saved"]')).not.toBeNull();
    expect(railSession.querySelector('[data-handle="stat-dismissed"]')).not.toBeNull();
  });
});
