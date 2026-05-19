/**
 * @vitest-environment jsdom
 *
 * app-shell — navigation link targets (AC-V1, AC-V2)
 *
 * Tests that nav and tab items link to the correct routes per spec:
 *   nav-feed / tab-feed  → /feed
 *   nav-saved / tab-saved → /saved
 *   nav-settings / tab-settings → /settings
 */
import { describe, it, expect } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderAppShell, byHandle } from "./helpers";

/** Return the href of the nearest anchor ancestor or the element itself. */
function hrefOf(el: Element): string | null {
  const anchor =
    el.tagName === "A"
      ? (el as HTMLAnchorElement)
      : el.closest("a");
  if (anchor) return anchor.getAttribute("href");
  // Some implementations use data-href or router link wrappers
  return (
    el.getAttribute("href") ??
    el.getAttribute("data-href") ??
    null
  );
}

describe("AC-V1 — left-rail navigation links to correct routes", () => {
  afterEach(() => {
    cleanup();
  });

  it("nav-feed links to /feed", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-feed");
    expect(hrefOf(el)).toBe("/feed");
  });

  it("nav-saved links to /saved", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-saved");
    expect(hrefOf(el)).toBe("/saved");
  });

  it("nav-settings links to /settings", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-settings");
    expect(hrefOf(el)).toBe("/settings");
  });
});

describe("AC-V1 — mobile tabbar links to correct routes", () => {
  afterEach(() => {
    cleanup();
  });

  it("tab-feed links to /feed", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "tab-feed");
    expect(hrefOf(el)).toBe("/feed");
  });

  it("tab-saved links to /saved", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "tab-saved");
    expect(hrefOf(el)).toBe("/saved");
  });

  it("tab-settings links to /settings", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "tab-settings");
    expect(hrefOf(el)).toBe("/settings");
  });
});
