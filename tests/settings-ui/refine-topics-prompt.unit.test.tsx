/**
 * @vitest-environment jsdom
 *
 * Unit tests for RefineTopicsPrompt — G7B RED phase.
 *
 * AC coverage:
 *   AC-TOPIC-FILTER-METRIC — Rage-dismiss metric surfaces "Refine your interests?" banner
 *
 * Module spec note:
 *   refine-prompt is shown when rage-dismiss threshold is tripped (AC-TOPIC-FILTER-METRIC).
 *   The banner uses the `refine-prompt` handle (design-manifest §settings row: RefineTopicsPrompt).
 *
 * Mocked integrations:
 *   contract://rage-dismiss-aggregate → feed-api (getRageDismissRates)
 *
 * Handles referenced:
 *   refine-prompt
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import type { TopicRageRate } from "@shared-types";

// ── Module under test ─────────────────────────────────────────────────────────
import { RefineTopicsPrompt } from "@features/settings/RefineTopicsPrompt";

// ── Fixtures ──────────────────────────────────────────────────────────────────
function makeRageRate(overrides: Partial<TopicRageRate> = {}): TopicRageRate {
  return {
    topic: "sports",
    rageRate: 0.35,
    sampleCount: 100,
    ...overrides,
  };
}

// ── AC-TOPIC-FILTER-METRIC — Banner visibility ────────────────────────────────

describe("AC-TOPIC-FILTER-METRIC — RefineTopicsPrompt shows when rage-dismiss threshold exceeded", () => {
  it("renders refine-prompt handle when rageRate > 0.30 for a topic", () => {
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "sports", rageRate: 0.35 })]}
        visible
      />
    );
    expect(screen.getByTestId("refine-prompt")).toBeDefined();
  });

  it("refine-prompt text contains a call to adjust topics on the Settings page", () => {
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "sports", rageRate: 0.35 })]}
        visible
      />
    );
    const banner = screen.getByTestId("refine-prompt");
    expect(banner.textContent?.toLowerCase()).toMatch(/refine|interests|topics/i);
  });

  it("does not render refine-prompt when visible=false even if rageRate is high", () => {
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "sports", rageRate: 0.45 })]}
        visible={false}
      />
    );
    expect(screen.queryByTestId("refine-prompt")).toBeNull();
  });

  it("does not render refine-prompt when rageRate is below 0.30 threshold", () => {
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "tech", rageRate: 0.15 })]}
        visible={true}
      />
    );
    expect(screen.queryByTestId("refine-prompt")).toBeNull();
  });

  it("renders refine-prompt when rageRate equals 0.30 threshold (inclusive boundary)", () => {
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "tech", rageRate: 0.30 })]}
        visible={true}
      />
    );
    expect(screen.getByTestId("refine-prompt")).toBeDefined();
  });

  it("refine-prompt is dismissable — disappears after clicking dismiss action", async () => {
    const onDismiss = vi.fn();
    render(
      <RefineTopicsPrompt
        rageDismissRates={[makeRageRate({ topic: "sports", rageRate: 0.35 })]}
        visible
        onDismiss={onDismiss}
      />
    );
    // A dismiss control must exist within the banner
    const banner = screen.getByTestId("refine-prompt");
    const dismissControl =
      banner.querySelector("[data-testid=refine-prompt-dismiss]") ??
      banner.querySelector("button[aria-label]") ??
      banner.querySelector("button");
    expect(dismissControl).not.toBeNull();
    await userEvent.click(dismissControl!);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
