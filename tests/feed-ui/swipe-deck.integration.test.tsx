/**
 * @vitest-environment jsdom
 *
 * Integration tests for SwipeDeck — verifies the user-facing flows that
 * tie together server actions, keyboard navigation, undo grace, rage-dismiss
 * analytics, empty / end-of-deck states, and card advancement.
 */

import React from "react";
import { render, screen, act, fireEvent } from "@testing-library/react";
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
function makeArticle(id: string, topic: NormalizedArticle["topic"] = "tech"): NormalizedArticle {
  return {
    id,
    url: `https://example.com/${id}`,
    canonicalUrl: `https://example.com/${id}`,
    title: `Article ${id}`,
    bodyExcerpt: "Excerpt",
    summary: null,
    topic,
    source: "TechNews",
    additionalSources: [],
    publishedAt: new Date("2026-01-01T10:00:00Z"),
    dedupStatus: "canonical",
    summaryFailed: false,
    summaryFailedReason: null,
  };
}

function makePage(ids: string[], cursor: string | null = null): FeedPage {
  return { items: ids.map((id) => makeArticle(id)), nextCursor: cursor, total: ids.length };
}

interface RenderOpts {
  ids?: string[];
  page?: FeedPage;
  cookie?: string;
  onboardingComplete?: boolean;
}

function renderDeck({
  ids = ["a-1", "a-2", "a-3"],
  page,
  cookie = "session-int",
  onboardingComplete = true,
}: RenderOpts = {}) {
  const initialFeed = page ?? makePage(ids);
  return render(
    <SwipeDeck
      initialFeed={initialFeed}
      userId="user-int"
      sessionCookie={cookie}
      prefs={{ onboardingComplete, topics: ["tech"] }}
      firstVisit={false}
    />
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Initial render ────────────────────────────────────────────────────────────
describe("SwipeDeck integration — initial render", () => {
  it("renders the swipe-deck handle with action buttons when articles are present", () => {
    renderDeck({ ids: ["a-1", "a-2", "a-3"] });
    expect(screen.getByTestId("swipe-deck")).toBeInTheDocument();
    expect(screen.getByTestId("btn-save")).toBeInTheDocument();
    expect(screen.getByTestId("btn-dismiss")).toBeInTheDocument();
  });

  it("shows the correct card count for the initial deck", () => {
    renderDeck({ ids: ["a-1", "a-2", "a-3"] });
    expect(screen.getByTestId("deck-card-count").textContent).toBe("3");
  });

  it("renders the first article's title at the top of the stack", () => {
    renderDeck({ ids: ["top-id", "next-id", "last-id"] });
    expect(screen.getByText("Article top-id")).toBeInTheDocument();
    expect(screen.queryByText("Article next-id")).not.toBeInTheDocument();
  });
});

// ── Save flow ─────────────────────────────────────────────────────────────────
describe("SwipeDeck integration — save flow", () => {
  it("calls saveArticleFromFeed with (sessionCookie, articleId) on btn-save click", async () => {
    renderDeck({ ids: ["save-1", "save-2"], cookie: "cookie-xyz" });
    await act(async () => {
      screen.getByTestId("btn-save").click();
    });
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith("cookie-xyz", "save-1");
  });

  it("advances to the next card after a save", async () => {
    renderDeck({ ids: ["save-1", "save-2"] });
    expect(screen.getByText("Article save-1")).toBeInTheDocument();

    await act(async () => {
      screen.getByTestId("btn-save").click();
    });

    expect(screen.queryByText("Article save-1")).not.toBeInTheDocument();
    expect(screen.getByText("Article save-2")).toBeInTheDocument();
    expect(screen.getByTestId("deck-card-count").textContent).toBe("1");
  });
});

// ── Dismiss flow + rage-dismiss event ────────────────────────────────────────
describe("SwipeDeck integration — dismiss flow", () => {
  it("calls dismissArticleFromFeed with (sessionCookie, articleId) on btn-dismiss click", async () => {
    renderDeck({ ids: ["dis-1", "dis-2"], cookie: "cookie-abc" });
    await act(async () => {
      screen.getByTestId("btn-dismiss").click();
    });
    expect(mockDismiss).toHaveBeenCalledTimes(1);
    expect(mockDismiss).toHaveBeenCalledWith("cookie-abc", "dis-1");
  });

  it("shows btn-undo-dismiss after a dismiss action", async () => {
    renderDeck({ ids: ["dis-1", "dis-2"] });
    await act(async () => {
      screen.getByTestId("btn-dismiss").click();
    });
    expect(screen.getByTestId("btn-undo-dismiss")).toBeInTheDocument();
  });

  it("dispatches feed:rage-dismiss CustomEvent after 3 quick dismisses with topic in detail", async () => {
    const listener = vi.fn();
    window.addEventListener("feed:rage-dismiss", listener as EventListener);

    renderDeck({ ids: ["rd-1", "rd-2", "rd-3", "rd-4"] });

    await act(async () => { screen.getByTestId("btn-dismiss").click(); });
    await act(async () => { screen.getByTestId("btn-dismiss").click(); });
    await act(async () => { screen.getByTestId("btn-dismiss").click(); });

    expect(listener).toHaveBeenCalledTimes(1);
    const evt = listener.mock.calls[0][0] as CustomEvent<{ topic: string; articleId: string }>;
    expect(evt.detail.topic).toBe("tech");
    expect(evt.detail.articleId).toBe("rd-3");

    window.removeEventListener("feed:rage-dismiss", listener as EventListener);
  });
});

// ── Undo flow ─────────────────────────────────────────────────────────────────
describe("SwipeDeck integration — undo flow", () => {
  it("calls undoDismissArticle with (sessionCookie, articleId) on undo click", async () => {
    renderDeck({ ids: ["u-1", "u-2"], cookie: "cookie-undo" });

    await act(async () => { screen.getByTestId("btn-dismiss").click(); });
    await act(async () => { screen.getByTestId("btn-undo-dismiss").click(); });

    expect(mockUndoDismiss).toHaveBeenCalledTimes(1);
    expect(mockUndoDismiss).toHaveBeenCalledWith("cookie-undo", "u-1");
  });

  it("restores the dismissed card as the top of the deck after undo", async () => {
    renderDeck({ ids: ["u-1", "u-2"] });

    await act(async () => { screen.getByTestId("btn-dismiss").click(); });
    // After dismiss, top is u-2
    expect(screen.getByText("Article u-2")).toBeInTheDocument();

    await act(async () => { screen.getByTestId("btn-undo-dismiss").click(); });

    // u-1 restored at top
    expect(screen.getByText("Article u-1")).toBeInTheDocument();
    expect(screen.getByTestId("deck-card-count").textContent).toBe("2");
  });
});

// ── Keyboard navigation ──────────────────────────────────────────────────────
describe("SwipeDeck integration — keyboard navigation", () => {
  it("ArrowLeft on the deck dispatches the dismiss flow", async () => {
    renderDeck({ ids: ["k-1", "k-2"], cookie: "cookie-kbd" });

    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("swipe-deck"), { key: "ArrowLeft" });
    });

    expect(mockDismiss).toHaveBeenCalledWith("cookie-kbd", "k-1");
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("ArrowRight on the deck dispatches the save flow", async () => {
    renderDeck({ ids: ["k-1", "k-2"], cookie: "cookie-kbd" });

    await act(async () => {
      fireEvent.keyDown(screen.getByTestId("swipe-deck"), { key: "ArrowRight" });
    });

    expect(mockSave).toHaveBeenCalledWith("cookie-kbd", "k-1");
    expect(mockDismiss).not.toHaveBeenCalled();
  });
});

// ── Empty + end-of-deck states ───────────────────────────────────────────────
describe("SwipeDeck integration — empty and end-of-deck states", () => {
  it("shows feed-empty-state when initialFeed has zero articles and no emptyReason", () => {
    renderDeck({ page: { items: [], nextCursor: null, total: 0 } });
    expect(screen.getByTestId("feed-empty-state")).toBeInTheDocument();
    expect(screen.queryByTestId("swipe-deck")).not.toBeInTheDocument();
  });

  it("shows feed-all-caught-up when emptyReason is all-swiped", () => {
    render(
      <SwipeDeck
        initialFeed={{ items: [], nextCursor: null, total: 0, emptyReason: "all-swiped" } as FeedPage & { emptyReason: "all-swiped" }}
        userId="user-int"
        sessionCookie="session-int"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );
    expect(screen.getByTestId("feed-all-caught-up")).toBeInTheDocument();
  });

  it("reaches feed-empty-state after every article is consumed via save", async () => {
    vi.useFakeTimers();
    try {
      renderDeck({ ids: ["e-1", "e-2"] });

      await act(async () => { screen.getByTestId("btn-save").click(); });
      await act(async () => { screen.getByTestId("btn-save").click(); });

      // No pending undo from saves; once cards is empty, the empty state renders.
      expect(screen.getByTestId("feed-empty-state")).toBeInTheDocument();
      expect(screen.queryByTestId("btn-save")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
