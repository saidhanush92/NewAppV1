/**
 * @vitest-environment jsdom
 *
 * Journey test — flow-8: settings-topic-change-affects-feed — G7B RED phase.
 *
 * Source: flow-manifest.md §flow-8 (AC-35, AC-36, AC-37)
 *
 * Flow steps (from flow-manifest):
 *   1. navigate `/settings`
 *   2. assert-visible [data-testid=settings-email]
 *   3. assert-visible [data-testid=settings-saved-count]
 *   4. click [data-topic=business]          → settings-topic-business
 *   5. click button[data-testid=settings-save]
 *   6. assert-visible [data-testid=settings-toast-success]
 *   (feed navigation step is out of scope for unit boundary — tested as a unit seam assertion)
 *
 * Mocked integrations:
 *   contract://update-topics   → user-prefs  (updateTopics)
 *   contract://logout          → auth-session (logout)
 *   contract://saved-count     → saved-api   (getSavedCount)
 *   contract://rage-dismiss-aggregate → feed-api (getRageDismissRates)
 *
 * Handles exercised in this journey:
 *   screen-settings, settings-email, settings-saved-count,
 *   settings-topic-business, settings-save, settings-toast-success
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocked integration boundaries ─────────────────────────────────────────────
vi.mock("@features/settings/actions/updateTopics", () => ({
  updateTopics: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@features/settings/actions/logout", () => ({
  logout: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock("@features/settings/actions/getSavedCount", () => ({
  getSavedCount: vi.fn().mockResolvedValue(12),
}));

vi.mock("@features/settings/actions/getRageDismissRates", () => ({
  getRageDismissRates: vi.fn().mockResolvedValue([]),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/settings",
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { SettingsScreen } from "@features/settings/SettingsScreen";

// ── Journey — flow-8 ──────────────────────────────────────────────────────────

describe("flow-8 — settings-topic-change-affects-feed (AC-35, AC-36, AC-37)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("completes the full settings-save journey: page renders → email visible → saved-count visible → toggle topic → save → success toast", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");

    // Step 1: navigate `/settings` — render SettingsScreen (equivalent for unit boundary)
    render(
      <SettingsScreen
        email="e@example.com"
        savedCount={12}
        selectedTopics={["tech", "world"]}
        rageDismissRates={[]}
      />
    );

    // Step 2: assert-visible settings-email
    const emailEl = screen.getByTestId("settings-email");
    expect(emailEl.textContent).toContain("e@example.com");

    // Step 3: assert-visible settings-saved-count
    const savedCountEl = screen.getByTestId("settings-saved-count");
    expect(savedCountEl.textContent).toContain("12");

    // Step 4: click [data-topic=business] → settings-topic-business
    const businessChip = screen.getByTestId("settings-topic-business");
    expect(businessChip.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(businessChip);
    expect(screen.getByTestId("settings-topic-business").getAttribute("aria-pressed")).toBe("true");

    // Step 5: click button[data-testid=settings-save]
    await userEvent.click(screen.getByTestId("settings-save"));

    // Verify updateTopics was called with the new selection (AC-36 seam assertion)
    await waitFor(() => {
      expect(updateTopics).toHaveBeenCalledOnce();
      const [calledWith] = (updateTopics as ReturnType<typeof vi.fn>).mock.calls[0] as [string[]];
      expect(calledWith).toContain("business");
      expect(calledWith).toContain("tech");
      expect(calledWith).toContain("world");
    });

    // Step 6: assert-visible settings-toast-success
    await waitFor(() => {
      expect(screen.getByTestId("settings-toast-success")).toBeDefined();
    });
  });

  it("flow-8 invariant: settings-save is not disabled before any interaction (AC-37 save enabled state)", () => {
    render(
      <SettingsScreen
        email="e@example.com"
        savedCount={5}
        selectedTopics={["tech"]}
        rageDismissRates={[]}
      />
    );
    const saveBtn = screen.getByTestId("settings-save");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);
    expect(saveBtn.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("flow-8 invariant: deselecting the only topic in the flow does not empty the selection (AC-37)", async () => {
    render(
      <SettingsScreen
        email="e@example.com"
        savedCount={3}
        selectedTopics={["tech"]}
        rageDismissRates={[]}
      />
    );

    // Attempt to deselect the single remaining topic
    await userEvent.click(screen.getByTestId("settings-topic-tech"));

    // Tech chip must remain selected — invariant enforced
    expect(screen.getByTestId("settings-topic-tech").getAttribute("aria-pressed")).toBe("true");
  });
});
