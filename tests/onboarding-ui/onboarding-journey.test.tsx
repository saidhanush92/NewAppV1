/**
 * @vitest-environment jsdom
 *
 * Journey tests — Onboarding flow (onboarding-ui module)
 * Gate 7B RED phase.
 *
 * Flow: new-user-onboarding
 *   Step 1: User lands on /onboarding → screen-onboarding renders
 *   Step 2: User sees topic grid (onboarding-topics) with all topic chips
 *   Step 3: User reads the hint (onboarding-hint) and selects topics
 *   Step 4: Continue button (onboarding-continue) becomes enabled
 *   Step 5: User clicks Continue → saveInitialTopics called → redirect to /
 *
 * AC coverage:
 *   AC-7      — All topic handles present; hint renders
 *   AC-8      — Continue gate enforced during flow
 *   AC-9      — Topics saved and navigation fires on continue
 *   FR-ONB-1  — Shell renders correctly at the route entry point
 */

import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
vi.mock("@server/actions/userPrefs", () => ({
  saveInitialTopics: vi.fn(),
}));

const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { OnboardingShell } from "@features/onboarding/OnboardingShell";
import { saveInitialTopics } from "@server/actions/userPrefs";

// ── Helpers ───────────────────────────────────────────────────────────────────

const USER_ID = "user-journey-test";

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Full happy-path onboarding journey ────────────────────────────────────────

describe("Journey: new-user-onboarding — happy path (single topic)", () => {
  it("walks all flow steps: screen renders → topic selected → continue → saved → redirected", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    // Step 1: screen-onboarding renders
    render(<OnboardingShell userId={USER_ID} />);
    const screenOnboarding = screen.getByTestId("screen-onboarding");
    expect(screenOnboarding).toBeDefined();

    // Step 2: topic grid and all topic handles visible
    const grid = within(screenOnboarding).getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-tech")).toBeDefined();
    expect(within(grid).getByTestId("topic-business")).toBeDefined();
    expect(within(grid).getByTestId("topic-world")).toBeDefined();
    expect(within(grid).getByTestId("topic-science")).toBeDefined();
    expect(within(grid).getByTestId("topic-sports")).toBeDefined();

    // Step 3a: hint text present before selection
    const hint = within(screenOnboarding).getByTestId("onboarding-hint");
    expect((hint.textContent ?? "").trim().length).toBeGreaterThan(0);

    // Step 3b: continue is disabled before selection
    const continueBtn = within(screenOnboarding).getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(true);

    // Step 3c: user selects tech topic
    await userEvent.click(within(grid).getByTestId("topic-tech"));

    // Step 4: continue becomes enabled
    expect((continueBtn as HTMLButtonElement).disabled).toBe(false);

    // Step 5: user clicks continue
    await userEvent.click(continueBtn);

    // Step 5a: saveInitialTopics called with correct arguments
    await waitFor(() => {
      expect(saveInitialTopics).toHaveBeenCalledWith(USER_ID, expect.arrayContaining(["tech"]));
    });

    // Step 5b: router redirects to feed
    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith("/");
    });
  });
});

describe("Journey: new-user-onboarding — multi-topic selection", () => {
  it("walks flow steps with three topics selected, all included in save payload", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    // Step 1 & 2: screen and grid render
    render(<OnboardingShell userId={USER_ID} />);
    const grid = screen.getByTestId("onboarding-topics");

    // Step 3: select three topics
    await userEvent.click(within(grid).getByTestId("topic-business"));
    await userEvent.click(within(grid).getByTestId("topic-world"));
    await userEvent.click(within(grid).getByTestId("topic-science"));

    // Step 4: continue is enabled
    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(false);

    // Step 5: continue clicked
    await userEvent.click(continueBtn);

    // All selected topics persisted
    await waitFor(() => {
      expect(saveInitialTopics).toHaveBeenCalledWith(
        USER_ID,
        expect.arrayContaining(["business", "world", "science"])
      );
    });

    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith("/");
    });
  });
});

describe("Journey: new-user-onboarding — select-deselect-reselect path", () => {
  it("deselected topics are excluded; reselected topics are included on continue", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    render(<OnboardingShell userId={USER_ID} />);
    const grid = screen.getByTestId("onboarding-topics");

    // Select tech and sports
    await userEvent.click(within(grid).getByTestId("topic-tech"));
    await userEvent.click(within(grid).getByTestId("topic-sports"));

    // Deselect sports
    await userEvent.click(within(grid).getByTestId("topic-sports"));

    // Reselect science
    await userEvent.click(within(grid).getByTestId("topic-science"));

    // Continue should be enabled (tech + science selected)
    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(false);

    await userEvent.click(continueBtn);

    await waitFor(() => {
      const [, topics] = vi.mocked(saveInitialTopics).mock.calls[0]!;
      expect(topics).toContain("tech");
      expect(topics).toContain("science");
      expect(topics).not.toContain("sports");
    });
  });
});

describe("Journey: new-user-onboarding — blocked path (no selection)", () => {
  it("flow is blocked at step 4: user cannot proceed without selecting a topic", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    // Steps 1-3: screen renders, no topic selected
    const screenOnboarding = screen.getByTestId("screen-onboarding");
    expect(screenOnboarding).toBeDefined();
    expect(screen.getByTestId("onboarding-topics")).toBeDefined();
    expect(screen.getByTestId("onboarding-hint")).toBeDefined();

    // Continue is disabled — clicking it must not invoke saveInitialTopics
    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(true);

    await userEvent.click(continueBtn);

    expect(saveInitialTopics).not.toHaveBeenCalled();
    expect(mockRouterPush).not.toHaveBeenCalled();
  });
});
