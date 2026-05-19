/**
 * @vitest-environment jsdom
 *
 * app-shell — WCAG 2.1 AA contrast / accessibility (AC-V4)
 *
 * Tests that nav elements carry accessible labels and interactive
 * elements meet minimum labelling requirements.
 * axe-core / @axe-core/react would provide the contrast ratio check;
 * that layer lives in the Playwright E2E suite. These unit tests
 * assert structural accessibility markers required by WCAG 2.1 AA.
 */
import { describe, it, expect } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderAppShell, byHandle } from "./helpers";

describe("AC-V4 — navigation landmarks carry accessible labels", () => {
  afterEach(() => {
    cleanup();
  });

  it("rail-nav has an aria-label or is inside a <nav> landmark", async () => {
    const { container } = await renderAppShell();
    const railNav = byHandle(container, "rail-nav");
    const isNav = railNav.tagName === "NAV";
    const hasLabel =
      railNav.getAttribute("aria-label") !== null ||
      railNav.getAttribute("aria-labelledby") !== null;
    const insideNav = railNav.closest("nav") !== null;
    expect(isNav || hasLabel || insideNav).toBe(true);
  });

  it("mobile-tabbar has an aria-label or is inside a <nav> landmark", async () => {
    const { container } = await renderAppShell();
    const tabbar = byHandle(container, "mobile-tabbar");
    const isNav = tabbar.tagName === "NAV";
    const hasLabel =
      tabbar.getAttribute("aria-label") !== null ||
      tabbar.getAttribute("aria-labelledby") !== null;
    const insideNav = tabbar.closest("nav") !== null;
    expect(isNav || hasLabel || insideNav).toBe(true);
  });

  it("nav-feed has an accessible text or aria-label", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-feed");
    const text = (el.textContent ?? "").trim();
    const label = el.getAttribute("aria-label") ?? "";
    expect(text.length + label.length).toBeGreaterThan(0);
  });

  it("nav-saved has an accessible text or aria-label", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-saved");
    const text = (el.textContent ?? "").trim();
    const label = el.getAttribute("aria-label") ?? "";
    expect(text.length + label.length).toBeGreaterThan(0);
  });

  it("nav-settings has an accessible text or aria-label", async () => {
    const { container } = await renderAppShell();
    const el = byHandle(container, "nav-settings");
    const text = (el.textContent ?? "").trim();
    const label = el.getAttribute("aria-label") ?? "";
    expect(text.length + label.length).toBeGreaterThan(0);
  });
});

describe("AC-V4 — masthead carries a landmark or heading", () => {
  afterEach(() => {
    cleanup();
  });

  it("masthead is a <header> element or inside one", async () => {
    const { container } = await renderAppShell();
    const masthead = byHandle(container, "masthead");
    const isHeader = masthead.tagName === "HEADER";
    const insideHeader = masthead.closest("header") !== null;
    expect(isHeader || insideHeader).toBe(true);
  });

  it("brand element is non-empty", async () => {
    const { container } = await renderAppShell();
    const brand = byHandle(container, "brand");
    const hasText = (brand.textContent ?? "").trim().length > 0;
    const hasImage = brand.querySelector("img, svg") !== null;
    expect(hasText || hasImage).toBe(true);
  });
});
