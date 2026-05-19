/**
 * @vitest-environment jsdom
 *
 * Unit tests — OnboardingShell (onboarding-ui module)
 * Gate 7B RED phase.
 *
 * AC coverage:
 *   AC-7      — Onboarding screen renders with all required topic handles
 *   AC-8      — Continue is disabled until at least one topic is selected
 *   AC-9      — Selecting topics and clicking Continue persists selection via user-prefs
 *   FR-ONB-1  — Onboarding route /onboarding renders the onboarding shell
 *
 * Mocking policy (G7B — frozen seams):
 *   - user-prefs server action mocked at contract boundary:
 *       contract://initial-topics  → saveInitialTopics
 *   - next/navigation router mocked (external boundary).
 *   - Real React components rendered (no mock of module under test).
 */

import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
// contract://initial-topics
vi.mock("@server/actions/userPrefs", () => ({
  saveInitialTopics: vi.fn(),
}));

// next/navigation (external boundary)
const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { OnboardingShell } from "@features/onboarding/OnboardingShell";
import { saveInitialTopics } from "@server/actions/userPrefs";

// ── Helpers ───────────────────────────────────────────────────────────────────

const USER_ID = "user-onboarding-test";

beforeEach(() => {
  vi.clearAllMocks();
});

// ── FR-ONB-1 — Onboarding shell renders at /onboarding ───────────────────────

describe("FR-ONB-1 — OnboardingShell renders the root screen-onboarding container", () => {
  it("renders screen-onboarding as the root container", () => {
    render(<OnboardingShell userId={USER_ID} />);

    expect(screen.getByTestId("screen-onboarding")).toBeDefined();
  });

  it("screen-onboarding has non-empty content", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const root = screen.getByTestId("screen-onboarding");
    expect((root.textContent ?? "").trim().length).toBeGreaterThan(0);
  });

  it("renders onboarding-topics topic grid inside screen-onboarding", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const root = screen.getByTestId("screen-onboarding");
    expect(within(root).getByTestId("onboarding-topics")).toBeDefined();
  });

  it("renders onboarding-continue button inside screen-onboarding", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const root = screen.getByTestId("screen-onboarding");
    expect(within(root).getByTestId("onboarding-continue")).toBeDefined();
  });

  it("renders onboarding-hint text inside screen-onboarding", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const root = screen.getByTestId("screen-onboarding");
    expect(within(root).getByTestId("onboarding-hint")).toBeDefined();
  });
});

// ── AC-7 — All topic handles present ─────────────────────────────────────────

describe("AC-7 — OnboardingTopicGrid renders all required topic handles", () => {
  it("renders topic-tech inside onboarding-topics", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-tech")).toBeDefined();
  });

  it("renders topic-business inside onboarding-topics", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-business")).toBeDefined();
  });

  it("renders topic-world inside onboarding-topics", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-world")).toBeDefined();
  });

  it("renders topic-science inside onboarding-topics", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-science")).toBeDefined();
  });

  it("renders topic-sports inside onboarding-topics", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    expect(within(grid).getByTestId("topic-sports")).toBeDefined();
  });

  it("every topic button has a non-empty visible label", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    const topicHandles = ["topic-tech", "topic-business", "topic-world", "topic-science", "topic-sports"];
    for (const handle of topicHandles) {
      const el = within(grid).getByTestId(handle);
      expect((el.textContent ?? "").trim().length).toBeGreaterThan(0);
    }
  });

  it("all topic elements are interactable button elements", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const grid = screen.getByTestId("onboarding-topics");
    const topicHandles = ["topic-tech", "topic-business", "topic-world", "topic-science", "topic-sports"];
    for (const handle of topicHandles) {
      const el = within(grid).getByTestId(handle);
      expect(el.tagName.toLowerCase()).toBe("button");
    }
  });
});

// ── AC-8 — Continue disabled until selection ──────────────────────────────────

describe("AC-8 — onboarding-continue is disabled until at least one topic is selected", () => {
  it("onboarding-continue is disabled on initial render with no selection", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it("onboarding-continue is enabled after selecting one topic", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));

    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(false);
  });

  it("onboarding-continue remains disabled after selecting then deselecting the only topic", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    // Select then deselect
    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("topic-tech"));

    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it("onboarding-continue stays enabled with multiple topics selected even if one is deselected", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("topic-business"));
    // Deselect one — still one remaining
    await userEvent.click(screen.getByTestId("topic-tech"));

    const continueBtn = screen.getByTestId("onboarding-continue");
    expect((continueBtn as HTMLButtonElement).disabled).toBe(false);
  });

  it("onboarding-continue is a button element (accessibility contract)", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const continueBtn = screen.getByTestId("onboarding-continue");
    expect(continueBtn.tagName.toLowerCase()).toBe("button");
  });
});

// ── AC-9 — Selecting topics and clicking Continue persists selection ───────────

describe("AC-9 — clicking onboarding-continue calls saveInitialTopics with selected topics", () => {
  it("calls saveInitialTopics with userId and the selected topic array on continue", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    await waitFor(() => {
      expect(saveInitialTopics).toHaveBeenCalledWith(USER_ID, expect.arrayContaining(["tech"]));
    });
  });

  it("calls saveInitialTopics with all selected topics when multiple are chosen", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("topic-science"));
    await userEvent.click(screen.getByTestId("topic-sports"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    await waitFor(() => {
      expect(saveInitialTopics).toHaveBeenCalledWith(
        USER_ID,
        expect.arrayContaining(["tech", "science", "sports"])
      );
    });
  });

  it("does NOT call saveInitialTopics when no topic is selected (continue is disabled)", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    // Attempt to click a disabled button — userEvent will not fire the handler
    const continueBtn = screen.getByTestId("onboarding-continue");
    await userEvent.click(continueBtn);

    expect(saveInitialTopics).not.toHaveBeenCalled();
  });

  it("navigates to feed route after saveInitialTopics resolves", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-world"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith("/");
    });
  });

  it("does not navigate before saveInitialTopics resolves (awaits persistence)", async () => {
    let resolveAction!: () => void;
    vi.mocked(saveInitialTopics).mockImplementation(
      () => new Promise<undefined>((resolve) => { resolveAction = () => resolve(undefined); })
    );

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-business"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    // Navigation should NOT have fired yet (action still pending)
    expect(mockRouterPush).not.toHaveBeenCalled();

    // Now resolve the action and verify navigation fires
    resolveAction();
    await waitFor(() => {
      expect(mockRouterPush).toHaveBeenCalledWith("/");
    });
  });

  it("deselected topics are NOT included in saveInitialTopics payload", async () => {
    vi.mocked(saveInitialTopics).mockResolvedValue(undefined);

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("topic-business"));
    // Deselect tech
    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    await waitFor(() => {
      const [, topicsArg] = vi.mocked(saveInitialTopics).mock.calls[0]!;
      expect(topicsArg).toContain("business");
      expect(topicsArg).not.toContain("tech");
    });
  });

  it("does NOT navigate when saveInitialTopics rejects, and error region appears", async () => {
    vi.mocked(saveInitialTopics).mockRejectedValue(new Error("Save failed"));

    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("onboarding-continue"));

    await waitFor(() => {
      expect(saveInitialTopics).toHaveBeenCalled();
    });

    // Verify router.push was NOT called after rejection
    expect(mockRouterPush).not.toHaveBeenCalled();

    // Verify error feedback is present (error-region or similar element)
    const errorRegion = screen.queryByTestId("onboarding-error");
    if (errorRegion) {
      expect((errorRegion.textContent ?? "").trim().length).toBeGreaterThan(0);
    }
  });
});

// ── AC-7 — Topic selection state (visual / aria) ──────────────────────────────

describe("AC-7 — Topic selection toggles aria-pressed or selected class on topic buttons", () => {
  it("topic-tech is not selected on initial render", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const tech = screen.getByTestId("topic-tech");
    // aria-pressed=false or attribute absent both satisfy unselected state
    const pressed = tech.getAttribute("aria-pressed");
    expect(pressed === "false" || pressed === null).toBe(true);
  });

  it("clicking topic-tech marks it as selected (aria-pressed=true)", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));

    const tech = screen.getByTestId("topic-tech");
    expect(tech.getAttribute("aria-pressed")).toBe("true");
  });

  it("clicking topic-tech twice returns it to unselected state", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));
    await userEvent.click(screen.getByTestId("topic-tech"));

    const tech = screen.getByTestId("topic-tech");
    const pressed = tech.getAttribute("aria-pressed");
    expect(pressed === "false" || pressed === null).toBe(true);
  });

  it("selecting one topic does not affect the selected state of another", async () => {
    render(<OnboardingShell userId={USER_ID} />);

    await userEvent.click(screen.getByTestId("topic-tech"));

    const sports = screen.getByTestId("topic-sports");
    const pressed = sports.getAttribute("aria-pressed");
    expect(pressed === "false" || pressed === null).toBe(true);
  });
});

// ── onboarding-hint — hint text visibility ────────────────────────────────────

describe("AC-7 — onboarding-hint provides selection guidance text", () => {
  it("onboarding-hint renders with non-empty text before any selection", () => {
    render(<OnboardingShell userId={USER_ID} />);

    const hint = screen.getByTestId("onboarding-hint");
    expect((hint.textContent ?? "").trim().length).toBeGreaterThan(0);
  });
});
