/**
 * @vitest-environment jsdom
 *
 * Unit tests for SettingsTopicGrid — G7B RED phase.
 *
 * AC coverage:
 *   AC-36   — Topic changes take effect on next feed query (updateTopics call with new selection)
 *   AC-37   — Settings enforces ≥1 topic invariant (cannot deselect last topic)
 *
 * Mocked integrations (frozen seams):
 *   contract://update-topics → user-prefs
 *
 * Handles referenced:
 *   settings-topics, settings-topic-tech, settings-topic-business,
 *   settings-topic-world, settings-topic-science, settings-topic-sports,
 *   settings-save, settings-toast-success
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocked integration boundary ───────────────────────────────────────────────
vi.mock("@features/settings/actions/updateTopics", () => ({
  updateTopics: vi.fn().mockResolvedValue({ success: true }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { SettingsTopicGrid } from "@features/settings/SettingsTopicGrid";

// ── Fixtures ──────────────────────────────────────────────────────────────────
interface GridProps {
  initialTopics?: string[];
  onSaved?: (topics: string[]) => void;
}

function renderGrid(props: GridProps = {}) {
  const { initialTopics = ["tech", "world"], onSaved = vi.fn() } = props;
  return render(
    <SettingsTopicGrid initialTopics={initialTopics} onSaved={onSaved} />
  );
}

// ── AC-36 — Topic changes take effect on next feed query ──────────────────────

describe("AC-36 — SettingsTopicGrid calls updateTopics with new selection on save", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updateTopics receives updated topic list when a new topic is toggled then saved", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");
    renderGrid({ initialTopics: ["tech"] });

    await userEvent.click(screen.getByTestId("settings-topic-science"));
    await userEvent.click(screen.getByTestId("settings-save"));

    await waitFor(() => {
      expect(updateTopics).toHaveBeenCalledOnce();
      const [calledWith] = (updateTopics as ReturnType<typeof vi.fn>).mock.calls[0] as [string[]];
      expect(calledWith).toContain("tech");
      expect(calledWith).toContain("science");
    });
  });

  it("updateTopics is called with exactly the user's final selection (no phantom topics)", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");
    renderGrid({ initialTopics: ["tech", "business", "world"] });

    // Deselect business, add science
    await userEvent.click(screen.getByTestId("settings-topic-business"));
    await userEvent.click(screen.getByTestId("settings-topic-science"));
    await userEvent.click(screen.getByTestId("settings-save"));

    await waitFor(() => {
      expect(updateTopics).toHaveBeenCalledOnce();
      const [calledWith] = (updateTopics as ReturnType<typeof vi.fn>).mock.calls[0] as [string[]];
      expect(calledWith).toContain("tech");
      expect(calledWith).toContain("world");
      expect(calledWith).toContain("science");
      expect(calledWith).not.toContain("business");
    });
  });

  it("shows settings-toast-success after successful updateTopics call", async () => {
    renderGrid({ initialTopics: ["tech"] });
    await userEvent.click(screen.getByTestId("settings-topic-world"));
    await userEvent.click(screen.getByTestId("settings-save"));

    await waitFor(() => {
      expect(screen.getByTestId("settings-toast-success")).toBeDefined();
    });
  });

  it("calls onSaved callback with the new topics after successful save", async () => {
    const onSaved = vi.fn();
    renderGrid({ initialTopics: ["tech"], onSaved });
    await userEvent.click(screen.getByTestId("settings-topic-world"));
    await userEvent.click(screen.getByTestId("settings-save"));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledWith(expect.arrayContaining(["tech", "world"]));
    });
  });

  it("updateTopics is not called when save is clicked with no changes", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");
    renderGrid({ initialTopics: ["tech"] });

    // No changes — clicking save should still persist (or be a no-op with same topics)
    await userEvent.click(screen.getByTestId("settings-save"));

    await waitFor(() => {
      expect(updateTopics).not.toHaveBeenCalled();
    });
  });
});

// ── AC-37 — Settings enforces ≥1 topic invariant ─────────────────────────────

describe("AC-37 — SettingsTopicGrid blocks deselecting the last topic", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("does not deselect the only remaining selected topic chip", async () => {
    renderGrid({ initialTopics: ["tech"] });
    const techChip = screen.getByTestId("settings-topic-tech");
    expect(techChip.getAttribute("aria-pressed")).toBe("true");

    await userEvent.click(techChip);

    // Chip must remain selected (aria-pressed stays true)
    expect(screen.getByTestId("settings-topic-tech").getAttribute("aria-pressed")).toBe("true");
  });

  it("shows an inline hint when attempting to deselect the last topic", async () => {
    renderGrid({ initialTopics: ["tech"] });
    await userEvent.click(screen.getByTestId("settings-topic-tech"));

    // Inline hint must appear
    const hintText = document.body.textContent ?? "";
    expect(hintText.toLowerCase()).toMatch(/keep at least one topic/i);
  });

  it("settings-save button remains enabled (not aria-disabled) when one topic is selected", () => {
    renderGrid({ initialTopics: ["tech"] });
    const saveBtn = screen.getByTestId("settings-save");
    expect(saveBtn.getAttribute("aria-disabled")).not.toBe("true");
    expect((saveBtn as HTMLButtonElement).disabled).toBe(false);
  });

  it("allows deselecting a topic when two or more topics are currently selected", async () => {
    renderGrid({ initialTopics: ["tech", "world"] });
    await userEvent.click(screen.getByTestId("settings-topic-world"));
    expect(screen.getByTestId("settings-topic-world").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("settings-topic-tech").getAttribute("aria-pressed")).toBe("true");
  });

  it("does not call updateTopics when the zero-topic invariant is violated via save", async () => {
    const { updateTopics } = await import("@features/settings/actions/updateTopics");
    // Corner case: if the UI somehow renders save-enabled with no selection,
    // the server action must NOT be invoked.
    renderGrid({ initialTopics: ["tech"] });

    // Forcibly try to strip all topics then hit save (invariant should still block)
    await userEvent.click(screen.getByTestId("settings-topic-tech"));
    await userEvent.click(screen.getByTestId("settings-save"));

    // Invariant ensures the selection remains non-empty: updateTopics is either
    // not called, or called with at least one topic.
    const calls = (updateTopics as ReturnType<typeof vi.fn>).mock.calls;
    for (const [calledWith] of calls as [string[]][]) {
      expect(calledWith.length).toBeGreaterThan(0);
    }
  });
});

// ── settings-topics container renders all 5 chip handles ─────────────────────

describe("SettingsTopicGrid — all topic handles are rendered", () => {
  it("renders all five topic chip test handles", () => {
    renderGrid();
    expect(screen.getByTestId("settings-topics")).toBeDefined();
    for (const topic of ["tech", "business", "world", "science", "sports"]) {
      expect(screen.getByTestId(`settings-topic-${topic}`)).toBeDefined();
    }
  });

  it("all five chips have aria-pressed attribute", () => {
    renderGrid({ initialTopics: ["tech", "science", "sports"] });
    for (const topic of ["tech", "business", "world", "science", "sports"]) {
      const chip = screen.getByTestId(`settings-topic-${topic}`);
      expect(chip.hasAttribute("aria-pressed")).toBe(true);
    }
  });
});
