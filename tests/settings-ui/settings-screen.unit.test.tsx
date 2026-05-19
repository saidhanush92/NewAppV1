/**
 * @vitest-environment jsdom
 *
 * Unit tests for SettingsScreen — G7B RED phase.
 *
 * AC coverage:
 *   AC-5    — Logout invalidates session and triggers logout-clicked event
 *   AC-35   — Settings page shows email, saved-count, and topic chips
 *   FR-SET-1 — Users can adjust topic filters; changes take effect on next feed query
 *
 * Mocked integrations (frozen seams per contract-lock.yaml):
 *   contract://update-topics   → user-prefs
 *   contract://logout          → auth-session
 *   contract://saved-count     → saved-api
 *   contract://rage-dismiss-aggregate → feed-api
 *
 * Handles referenced (from design-manifest §settings):
 *   screen-settings, settings-email, settings-saved-count, settings-topics,
 *   settings-topic-tech, settings-topic-business, settings-topic-world,
 *   settings-topic-science, settings-topic-sports, settings-save,
 *   settings-toast-success, settings-logout, refine-prompt
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocked integration boundaries ─────────────────────────────────────────────
// contract://update-topics (user-prefs)
vi.mock("@features/settings/actions/updateTopics", () => ({
  updateTopics: vi.fn().mockResolvedValue({ success: true }),
}));

// contract://logout (auth-session)
vi.mock("@features/settings/actions/logout", () => ({
  logout: vi.fn().mockResolvedValue({ success: true }),
}));

// contract://saved-count (saved-api)
vi.mock("@features/settings/actions/getSavedCount", () => ({
  getSavedCount: vi.fn().mockResolvedValue(12),
}));

// contract://rage-dismiss-aggregate (feed-api)
vi.mock("@features/settings/actions/getRageDismissRates", () => ({
  getRageDismissRates: vi.fn().mockResolvedValue([]),
}));

// Next.js router mock
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/settings",
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { SettingsScreen } from "@features/settings/SettingsScreen";

// ── Fixtures ─────────────────────────────────────────────────────────────────
// SettingsScreen receives email/savedCount/rageDismissRates as props (prop-driven from parent server component).
interface SettingsProps {
  email?: string;
  savedCount?: number;
  selectedTopics?: string[];
  rageDismissRates?: Array<{ topic: string; rageRate: number; sampleCount: number }>;
}

function renderSettings(props: SettingsProps = {}) {
  const {
    email = "e@example.com",
    savedCount = 12,
    selectedTopics = ["tech", "world"],
    rageDismissRates = [],
  } = props;
  return render(
    <SettingsScreen
      email={email}
      savedCount={savedCount}
      selectedTopics={selectedTopics}
      rageDismissRates={rageDismissRates}
    />
  );
}

// ── AC-35 — Settings shows email, saved-count, and editable topics ────────────

describe("AC-35 — SettingsScreen renders user info and topic chips", () => {
  it("renders the screen-settings root handle", () => {
    renderSettings();
    const root = screen.getByTestId("screen-settings");
    expect(root).toBeDefined();
  });

  it("renders settings-email showing the user email", () => {
    renderSettings({ email: "e@example.com" });
    const el = screen.getByTestId("settings-email");
    expect(el.textContent).toContain("e@example.com");
  });

  it("renders settings-saved-count displaying the saved article count", () => {
    renderSettings({ savedCount: 12 });
    const el = screen.getByTestId("settings-saved-count");
    expect(el.textContent).toContain("12");
  });

  it("renders settings-topics container holding all 5 topic chips", () => {
    renderSettings();
    expect(screen.getByTestId("settings-topics")).toBeDefined();
    expect(screen.getByTestId("settings-topic-tech")).toBeDefined();
    expect(screen.getByTestId("settings-topic-business")).toBeDefined();
    expect(screen.getByTestId("settings-topic-world")).toBeDefined();
    expect(screen.getByTestId("settings-topic-science")).toBeDefined();
    expect(screen.getByTestId("settings-topic-sports")).toBeDefined();
  });

  it("marks tech and world chips as selected when selectedTopics=['tech','world']", () => {
    renderSettings({ selectedTopics: ["tech", "world"] });
    const techChip = screen.getByTestId("settings-topic-tech");
    const worldChip = screen.getByTestId("settings-topic-world");
    const businessChip = screen.getByTestId("settings-topic-business");

    expect(techChip.getAttribute("aria-pressed")).toBe("true");
    expect(worldChip.getAttribute("aria-pressed")).toBe("true");
    expect(businessChip.getAttribute("aria-pressed")).toBe("false");
  });

  it("renders settings-save button", () => {
    renderSettings();
    expect(screen.getByTestId("settings-save")).toBeDefined();
  });

  it("renders settings-logout button", () => {
    renderSettings();
    expect(screen.getByTestId("settings-logout")).toBeDefined();
  });

  it("renders settings-saved-count with 0 when savedCount is 0", () => {
    renderSettings({ savedCount: 0 });
    const el = screen.getByTestId("settings-saved-count");
    expect(el.textContent).toContain("0");
  });
});

// ── AC-5 — Logout invalidates session ────────────────────────────────────────

describe("AC-5 — Logout button triggers session invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clicking settings-logout calls the logout server action", async () => {
    const { logout } = await import("@features/settings/actions/logout");
    renderSettings();
    const logoutBtn = screen.getByTestId("settings-logout");
    await userEvent.click(logoutBtn);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  it("logout button has accessible text indicating its purpose", () => {
    renderSettings();
    const logoutBtn = screen.getByTestId("settings-logout");
    const label = logoutBtn.textContent ?? logoutBtn.getAttribute("aria-label") ?? "";
    expect(label.toLowerCase()).toMatch(/log.?out|sign.?out/i);
  });
});

// ── FR-SET-1 — Users can adjust topic filters ─────────────────────────────────

describe("FR-SET-1 — Topic selection changes are adjustable", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("clicking an unselected topic chip toggles its aria-pressed to true", async () => {
    renderSettings({ selectedTopics: ["tech"] });
    const scienceChip = screen.getByTestId("settings-topic-science");
    expect(scienceChip.getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(scienceChip);
    expect(screen.getByTestId("settings-topic-science").getAttribute("aria-pressed")).toBe("true");
  });

  it("clicking a selected topic chip toggles its aria-pressed to false", async () => {
    renderSettings({ selectedTopics: ["tech", "science"] });
    const scienceChip = screen.getByTestId("settings-topic-science");
    expect(scienceChip.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(scienceChip);
    expect(screen.getByTestId("settings-topic-science").getAttribute("aria-pressed")).toBe("false");
  });

  it("clicking settings-save calls updateTopics with the current draft selection", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");
    renderSettings({ selectedTopics: ["tech"] });
    await userEvent.click(screen.getByTestId("settings-topic-science"));
    await userEvent.click(screen.getByTestId("settings-save"));
    await waitFor(() => {
      expect(updateTopics).toHaveBeenCalledWith(
        expect.arrayContaining(["tech", "science"])
      );
    });
  });

  it("shows settings-toast-success after a successful save", async () => {
    renderSettings({ selectedTopics: ["tech"] });
    await userEvent.click(screen.getByTestId("settings-topic-business"));
    await userEvent.click(screen.getByTestId("settings-save"));
    await waitFor(() => {
      expect(screen.getByTestId("settings-toast-success")).toBeDefined();
    });
  });

  it("settings-toast-success is not visible before saving", () => {
    renderSettings({ selectedTopics: ["tech"] });
    expect(screen.queryByTestId("settings-toast-success")).toBeNull();
  });
});
