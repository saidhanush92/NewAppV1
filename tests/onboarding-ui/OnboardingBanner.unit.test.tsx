/**
 * @vitest-environment jsdom
 *
 * Unit tests — OnboardingBanner (onboarding-ui module)
 * Gate 7B RED phase.
 *
 * AC coverage:
 *   AC-7  — onboarding-banner handle renders within the onboarding screen
 *   AC-9  — Banner reflects completed onboarding state correctly
 *
 * Mocking policy (G7B — frozen seams):
 *   - user-prefs server action mocked at contract boundary:
 *       contract://initial-topics  → saveInitialTopics
 *   - next/navigation router mocked (external boundary).
 *   - Real React components rendered (no mock of module under test).
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
vi.mock("@server/actions/userPrefs", () => ({
  saveInitialTopics: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { OnboardingBanner } from "@features/onboarding/OnboardingBanner";

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

// ── AC-7 — onboarding-banner handle renders ───────────────────────────────────

describe("AC-7 — OnboardingBanner renders onboarding-banner handle", () => {
  it("renders onboarding-banner testid when onboardingComplete is false", () => {
    render(<OnboardingBanner onboardingComplete={false} />);

    expect(screen.getByTestId("onboarding-banner")).toBeDefined();
  });

  it("does not render onboarding-banner when onboardingComplete is true", () => {
    render(<OnboardingBanner onboardingComplete={true} />);

    expect(screen.queryByTestId("onboarding-banner")).toBeNull();
  });

  it("onboarding-banner has non-empty visible content", () => {
    render(<OnboardingBanner onboardingComplete={false} />);

    const banner = screen.getByTestId("onboarding-banner");
    expect((banner.textContent ?? "").trim().length).toBeGreaterThan(0);
  });
});

// ── AC-9 — Banner reflects completed state ────────────────────────────────────

describe("AC-9 — OnboardingBanner completes and hides on completion signal", () => {
  it("onboarding-banner disappears when onboardingComplete prop changes to true", () => {
    const { rerender } = render(<OnboardingBanner onboardingComplete={false} />);

    expect(screen.getByTestId("onboarding-banner")).toBeDefined();

    rerender(<OnboardingBanner onboardingComplete={true} />);

    expect(screen.queryByTestId("onboarding-banner")).toBeNull();
  });

  it("onboarding-banner remains visible when onboardingComplete stays false", () => {
    const { rerender } = render(<OnboardingBanner onboardingComplete={false} />);
    rerender(<OnboardingBanner onboardingComplete={false} />);

    expect(screen.getByTestId("onboarding-banner")).toBeDefined();
  });
});
