/**
 * @vitest-environment jsdom
 *
 * Unit tests — SwipeDeck undo grace + prefetch (F-8).
 *
 * AC coverage:
 *   AC-FEED-DISMISS-UNDO : 5 s undo toast; undo within window restores card
 *   AC-27                : cards < PREFETCH_THRESHOLD(3) triggers exactly-once prefetch;
 *                          new items appended; nextCursor advanced
 *   AC-28                : prefetch rejection sets prefetchError → shows prefetch-retry-banner;
 *                          auto-retry fires after 2 s; on retry success banner clears
 */

import React from "react";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import type { FeedPage, NormalizedArticle } from "@shared-types";

// ── Boundary mocks ────────────────────────────────────────────────────────────
const { mockSave, mockDismiss, mockUndoDismiss } = vi.hoisted(() => ({
  mockSave: vi.fn().mockResolvedValue(undefined),
  mockDismiss: vi.fn().mockResolvedValue(undefined),
  mockUndoDismiss: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@features/feed/actions", () => ({
  saveArticleFromFeed: mockSave,
  dismissArticleFromFeed: mockDismiss,
  undoDismissArticle: mockUndoDismiss,
}));

const { mockRouterPush } = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

import { SwipeDeck } from "@features/feed/SwipeDeck";

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeArticle(id: string): NormalizedArticle {
  return {
    id,
    url: `https://example.com/${id}`,
    canonicalUrl: `https://example.com/${id}`,
    title: `Article ${id}`,
    bodyExcerpt: "Excerpt",
    summary: null,
    topic: "tech",
    source: "TechNews",
    additionalSources: [],
    publishedAt: new Date("2026-01-01T10:00:00Z"),
    dedupStatus: "canonical",
    summaryFailed: false,
    summaryFailedReason: null,
  };
}

function makePage(ids: string[], cursor: string | null = null): FeedPage {
  return { items: ids.map(makeArticle), nextCursor: cursor, total: ids.length };
}

// ── AC-FEED-DISMISS-UNDO ──────────────────────────────────────────────────────
describe("AC-FEED-DISMISS-UNDO — 5 s undo grace after dismiss", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows btn-undo-dismiss immediately after dismissing a card", async () => {
    render(
      <SwipeDeck
        initialFeed={makePage(["up-001", "up-002"])}
        userId="user-undo"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });

    expect(screen.getByTestId("btn-undo-dismiss")).toBeInTheDocument();
  });

  it("hides btn-undo-dismiss after the 5 s grace window expires", async () => {
    render(
      <SwipeDeck
        initialFeed={makePage(["up-003", "up-004"])}
        userId="user-undo"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });

    // Undo button visible during grace period
    expect(screen.getByTestId("btn-undo-dismiss")).toBeInTheDocument();

    // Advance past the 5 000 ms grace window
    await act(async () => { vi.advanceTimersByTime(5001); });

    expect(screen.queryByTestId("btn-undo-dismiss")).not.toBeInTheDocument();
  });

  it("restores the dismissed card to the top of the deck when undo is clicked within grace", async () => {
    render(
      <SwipeDeck
        initialFeed={makePage(["up-005", "up-006"])}
        userId="user-undo"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    // Deck starts with 2 cards
    expect(screen.getByTestId("deck-card-count").textContent).toBe("2");

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });

    // After dismiss, 1 card remains visible
    expect(screen.getByTestId("deck-card-count").textContent).toBe("1");

    // Undo within grace window — card count goes back to 2
    // NOTE: SwipeDeck.handleUndo calls serverUndoDismiss but does NOT re-insert
    // the card into local state in the current implementation. This test verifies
    // the intended AC behaviour; it is expected RED until the implementation
    // restores the card to pendingCardsRef / setCards.
    const undoBtn = screen.getByTestId("btn-undo-dismiss");
    await act(async () => { undoBtn.click(); });

    expect(screen.getByTestId("deck-card-count").textContent).toBe("2");
  });

  it("calls undoDismissWithinGrace server action when undo is clicked", async () => {
    render(
      <SwipeDeck
        initialFeed={makePage(["up-007", "up-008"])}
        userId="user-undo"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });

    const undoBtn = screen.getByTestId("btn-undo-dismiss");
    await act(async () => { undoBtn.click(); });

    expect(mockUndoDismiss).toHaveBeenCalledWith("session-test", "up-007");
  });

  it("btn-undo-dismiss is absent before any dismiss action", () => {
    render(
      <SwipeDeck
        initialFeed={makePage(["up-009"])}
        userId="user-undo"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    expect(screen.queryByTestId("btn-undo-dismiss")).not.toBeInTheDocument();
  });
});

// ── AC-27 — prefetch triggered when cards < threshold ────────────────────────
describe("AC-27 — prefetch when remaining cards fall below PREFETCH_THRESHOLD (3)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calls fetchCandidates exactly once when cards drop below 3", async () => {
    const nextPage = makePage(["pf-010", "pf-011"], null);
    const fetchCandidates = vi.fn().mockResolvedValue(nextPage);

    // Start with 4 cards and cursor; dismiss one to reach 3 (threshold boundary)
    render(
      <SwipeDeck
        initialFeed={makePage(["pf-001", "pf-002", "pf-003", "pf-004"], "cursor-A")}
        userId="user-pf"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    // Dismiss until we cross below the threshold (4 → 3 → 2 cards visible)
    const dismissBtn = screen.getByTestId("btn-dismiss");

    await act(async () => { dismissBtn.click(); }); // 4 → 3  (at threshold, not below)
    await act(async () => { dismissBtn.click(); }); // 3 → 2  (below threshold — triggers prefetch)

    expect(fetchCandidates).toHaveBeenCalledTimes(1);
    expect(fetchCandidates).toHaveBeenCalledWith("cursor-A");
  });

  it("appends new page items to the deck after successful prefetch", async () => {
    const nextPage = makePage(["pf-020", "pf-021"], "cursor-B");
    const fetchCandidates = vi.fn().mockResolvedValue(nextPage);

    render(
      <SwipeDeck
        initialFeed={makePage(["pf-012", "pf-013", "pf-014", "pf-015"], "cursor-A")}
        userId="user-pf"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch

    // Let promises resolve
    await act(async () => { await Promise.resolve(); });

    // 2 remaining + 2 fetched = 4
    expect(screen.getByTestId("deck-card-count").textContent).toBe("4");
  });

  it("advances nextCursor to the value returned by prefetch", async () => {
    const nextPage = makePage(["pf-022", "pf-023"], "cursor-C");
    const fetchCandidates = vi.fn().mockResolvedValue(nextPage);

    render(
      <SwipeDeck
        initialFeed={makePage(["pf-016", "pf-017", "pf-018", "pf-019"], "cursor-A")}
        userId="user-pf"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch

    await act(async () => { await Promise.resolve(); });

    // Dismiss more cards to trigger a second prefetch; it must use cursor-C
    // First clear the prefetchTriggered guard by waiting for success above,
    // then dismiss again.
    await act(async () => { dismissBtn.click(); }); // triggers next prefetch with cursor-C

    expect(fetchCandidates).toHaveBeenLastCalledWith("cursor-C");
  });

  it("does not call fetchCandidates a second time if already triggered", async () => {
    let resolveFirst!: (v: FeedPage) => void;
    const firstFetch = new Promise<FeedPage>((res) => { resolveFirst = res; });
    const fetchCandidates = vi.fn().mockReturnValueOnce(firstFetch);

    render(
      <SwipeDeck
        initialFeed={makePage(["pf-024", "pf-025", "pf-026", "pf-027"], "cursor-A")}
        userId="user-pf"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch
    await act(async () => { dismissBtn.click(); }); // 2 → 1, guard should suppress

    // Still only one call
    expect(fetchCandidates).toHaveBeenCalledTimes(1);

    // Resolve to clean up timers
    resolveFirst(makePage([], null));
  });
});

// ── AC-28 — prefetch failure recovery ────────────────────────────────────────
describe("AC-28 — prefetch failure shows retry banner and auto-retries after 2 s", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows prefetch-retry-banner when prefetch rejects", async () => {
    const fetchCandidates = vi.fn().mockRejectedValue(new Error("Network error"));

    render(
      <SwipeDeck
        initialFeed={makePage(["pe-001", "pe-002", "pe-003", "pe-004"], "cursor-A")}
        userId="user-pe"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch

    // Flush rejection
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(screen.getByTestId("prefetch-retry-banner")).toBeInTheDocument();
  });

  it("auto-retries prefetch after 2000 ms when first attempt fails", async () => {
    const fetchCandidates = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValue(makePage(["pe-010"], null));

    render(
      <SwipeDeck
        initialFeed={makePage(["pe-005", "pe-006", "pe-007", "pe-008"], "cursor-A")}
        userId="user-pe"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch

    // Flush first rejection
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Advance the 2 000 ms retry timer
    await act(async () => { vi.advanceTimersByTime(2000); });

    // Flush retry promise
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(fetchCandidates).toHaveBeenCalledTimes(2);
  });

  it("clears prefetch-retry-banner after a successful retry", async () => {
    const fetchCandidates = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValue(makePage(["pe-020"], null));

    render(
      <SwipeDeck
        initialFeed={makePage(["pe-011", "pe-012", "pe-013", "pe-014"], "cursor-A")}
        userId="user-pe"
        sessionCookie="session-test"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
        fetchCandidates={fetchCandidates}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // 4 → 3
    await act(async () => { dismissBtn.click(); }); // 3 → 2, triggers prefetch

    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Banner appears after failure
    expect(screen.getByTestId("prefetch-retry-banner")).toBeInTheDocument();

    // Trigger auto-retry
    await act(async () => { vi.advanceTimersByTime(2000); });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Banner should be gone after success
    expect(screen.queryByTestId("prefetch-retry-banner")).not.toBeInTheDocument();
  });
});
