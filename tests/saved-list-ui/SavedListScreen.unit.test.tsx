/**
 * @vitest-environment jsdom
 *
 * Unit tests — SavedListScreen (saved-list-ui module)
 * Gate 7B RED phase.
 *
 * AC coverage:
 *   AC-30  — Saved list shows all right-swiped articles newest-first
 *   AC-31  — Removing from Saved is un-save (article becomes re-eligible)
 *   AC-32  — Tapping a Saved row opens article detail
 *   FR-SAVED-1 — Saved list renders empty state when list is empty
 *
 * Mocking policy (G7B — frozen seams):
 *   - saved-api server actions mocked at their contract boundary:
 *       contract://saved-list-page  → getSavedPage
 *       contract://unsave-article   → unsaveArticle
 *   - next/navigation router mocked (external boundary).
 *   - Real React components rendered (no mock of module under test).
 */

import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { SavedPage, NormalizedArticle, Topic } from "@shared-types";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
vi.mock("@features/saved/actions", () => ({
  unsaveArticleAction: vi.fn().mockResolvedValue(undefined),
  loadMoreSavedAction: vi.fn().mockResolvedValue({ articles: [], nextCursor: null }),
}));

// next/navigation (external boundary)
const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { SavedListScreen } from "@features/saved/SavedListScreen";
import { unsaveArticleAction, loadMoreSavedAction } from "@features/saved/actions";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeArticle(overrides: Partial<NormalizedArticle> = {}): NormalizedArticle {
  return {
    id: "art-saved-001",
    url: "https://example.com/article-1",
    canonicalUrl: "https://example.com/article-1",
    title: "Saved Article Title",
    bodyExcerpt: "Excerpt of the saved article.",
    publishedAt: new Date("2026-05-18T10:00:00Z"),
    source: "BBC",
    topic: "world" as Topic,
    additionalSources: ["Reuters"],
    dedupStatus: "canonical",
    summary: "AI summary of the article",
    summaryFailed: false,
    summaryFailedReason: null,
    ...overrides,
  };
}

const USER_ID = "user-saved-test";

// ── Helpers ───────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

function renderScreen(
  articles: NormalizedArticle[] = [],
  nextCursor: string | null = null,
  sessionCookie = "session-test"
) {
  return render(
    <SavedListScreen
      initialArticles={articles}
      nextCursor={nextCursor}
      sessionCookie={sessionCookie}
    />
  );
}

// ── AC-30 — Saved list renders articles newest-first ──────────────────────────

describe("AC-30 — SavedListScreen renders saved articles with required handles", () => {
  it("renders screen-saved testid as the root container", () => {
    renderScreen([makeArticle()]);

    expect(screen.getByTestId("screen-saved")).toBeDefined();
  });

  it("renders saved-list testid containing the article rows", () => {
    const articles = [
      makeArticle({ id: "art-1", title: "First Saved" }),
      makeArticle({ id: "art-2", title: "Second Saved" }),
    ];

    renderScreen(articles);

    expect(screen.getByTestId("saved-list")).toBeDefined();
  });

  it("renders a saved-row testid for each article in the list", () => {
    const articles = [
      makeArticle({ id: "art-row-1", title: "Row One" }),
      makeArticle({ id: "art-row-2", title: "Row Two" }),
      makeArticle({ id: "art-row-3", title: "Row Three" }),
    ];

    renderScreen(articles);

    const rows = screen.getAllByTestId("saved-row");
    expect(rows).toHaveLength(3);
  });

  it("displays the article title inside each saved-row", () => {
    const articles = [
      makeArticle({ id: "art-title-1", title: "Title Alpha" }),
      makeArticle({ id: "art-title-2", title: "Title Beta" }),
    ];

    renderScreen(articles);

    expect(screen.getByText("Title Alpha")).toBeDefined();
    expect(screen.getByText("Title Beta")).toBeDefined();
  });

  it("renders articles in the order provided (newest-first contract)", () => {
    // The API contract guarantees newest-first ordering; the UI must preserve it.
    const newestFirst = [
      makeArticle({ id: "art-newest", title: "Most Recent Save" }),
      makeArticle({ id: "art-oldest", title: "Oldest Save" }),
    ];

    renderScreen(newestFirst);

    const rows = screen.getAllByTestId("saved-row");
    expect(rows.length).toBeGreaterThanOrEqual(2);
    // The first row must contain the newest article title
    expect(rows[0]!.textContent).toContain("Most Recent Save");
    expect(rows[1]!.textContent).toContain("Oldest Save");
  });

  it("renders an empty saved-list when no articles are provided", () => {
    renderScreen([]);

    // saved-list must render but contain no saved-row elements
    expect(screen.getByTestId("saved-list")).toBeDefined();
    expect(screen.queryAllByTestId("saved-row")).toHaveLength(0);
  });

  it("renders a non-empty saved-list text content when no items exist (empty state label)", () => {
    renderScreen([]);

    // screen-saved should still be present with some visible empty-state cue
    const screen_saved = screen.getByTestId("screen-saved");
    expect((screen_saved.textContent ?? "").trim().length).toBeGreaterThan(0);
  });
});

// ── AC-31 — Unsave removes article from list ──────────────────────────────────

describe("AC-31 — unsave-button triggers removal from saved list", () => {
  it("renders an unsave-button inside each saved-row", () => {
    const articles = [
      makeArticle({ id: "art-unsave-1" }),
      makeArticle({ id: "art-unsave-2" }),
    ];

    renderScreen(articles);

    const buttons = screen.getAllByTestId("unsave-button");
    expect(buttons).toHaveLength(2);
  });

  it("clicking unsave-button calls unsaveArticleAction with (sessionCookie, articleId)", async () => {
    const article = makeArticle({ id: "art-to-unsave" });
    const sessionCookie = "test-cookie";
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    renderScreen([article], null, sessionCookie);

    await userEvent.click(screen.getByTestId("unsave-button"));

    expect(unsaveArticleAction).toHaveBeenCalledWith(sessionCookie, "art-to-unsave");
  });

  it("clicking unsave-button removes the article row from saved-list", async () => {
    const articles = [
      makeArticle({ id: "art-remove", title: "To Be Removed" }),
      makeArticle({ id: "art-keep", title: "Stays In List" }),
    ];
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    renderScreen(articles);

    expect(screen.getAllByTestId("saved-row")).toHaveLength(2);

    // Click the first unsave-button (corresponding to the first article)
    const buttons = screen.getAllByTestId("unsave-button");
    await userEvent.click(buttons[0]!);

    // The removed article title must no longer appear
    expect(screen.queryByText("To Be Removed")).toBeNull();
    // The kept article must still be visible
    expect(screen.getByText("Stays In List")).toBeDefined();
  });

  it("unsave-button is a button element (keyboard and accessibility contract)", () => {
    const article = makeArticle({ id: "art-btn-tag" });

    renderScreen([article]);

    const btn = screen.getByTestId("unsave-button");
    expect(btn.tagName.toLowerCase()).toBe("button");
  });

  it("does not call unsaveArticleAction again after row is already removed (double-click guard)", async () => {
    const article = makeArticle({ id: "art-double-click" });
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    renderScreen([article]);

    await userEvent.click(screen.getByTestId("unsave-button"));

    // After first click the row is gone
    await waitFor(() => {
      expect(screen.queryByTestId("unsave-button")).toBeNull();
    });

    expect(unsaveArticleAction).toHaveBeenCalledOnce();
  });
});

// ── AC-32 — Tapping a saved row navigates to article detail ───────────────────

describe("AC-32 — saved-row tap navigates to /article/:id", () => {
  it("clicking a saved-row body navigates to /article/[articleId]", async () => {
    const article = makeArticle({ id: "art-nav-001" });

    renderScreen([article]);

    await userEvent.click(screen.getByTestId("saved-row"));

    expect(mockRouterPush).toHaveBeenCalledWith("/article/art-nav-001");
  });

  it("navigation route uses the exact articleId provided (no truncation)", async () => {
    const longId = "art-uuid-0000-1111-2222-3333-4444";
    const article = makeArticle({ id: longId });

    renderScreen([article]);

    await userEvent.click(screen.getByTestId("saved-row"));

    expect(mockRouterPush).toHaveBeenCalledWith(`/article/${longId}`);
  });

  it("tapping a row does not trigger the unsave action", async () => {
    const article = makeArticle({ id: "art-tap-no-unsave" });

    renderScreen([article]);

    await userEvent.click(screen.getByTestId("saved-row"));

    expect(unsaveArticleAction).not.toHaveBeenCalled();
  });
});

// ── FR-SAVED-1 — Empty state rendering ───────────────────────────────────────

describe("FR-SAVED-1 — SavedListScreen empty state when no articles are saved", () => {
  it("renders screen-saved even when the list is empty", () => {
    renderScreen([]);

    expect(screen.getByTestId("screen-saved")).toBeDefined();
  });

  it("does not render any saved-row when list is empty", () => {
    renderScreen([]);

    expect(screen.queryAllByTestId("saved-row")).toHaveLength(0);
  });

  it("does not render any unsave-button when list is empty", () => {
    renderScreen([]);

    expect(screen.queryAllByTestId("unsave-button")).toHaveLength(0);
  });
});

// ── Load-more pagination via server action ──────────────────────────────────

describe("load-more pagination — appends articles via loadMoreSavedAction", () => {
  // Local IntersectionObserver mock that lets us trigger intersection manually.
  let intersectCb: IntersectionObserverCallback | null = null;

  class MockIO {
    constructor(cb: IntersectionObserverCallback) {
      intersectCb = cb;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }

  beforeEach(() => {
    intersectCb = null;
    vi.stubGlobal("IntersectionObserver", MockIO);
  });

  it("calls loadMoreSavedAction with (sessionCookie, cursor) on sentinel intersect", async () => {
    vi.mocked(loadMoreSavedAction).mockResolvedValueOnce({
      articles: [],
      nextCursor: null,
    });

    renderScreen([makeArticle({ id: "art-initial" })], "cursor-p2", "session-x");

    // Trigger the sentinel intersection
    await act(async () => {
      intersectCb?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });

    await waitFor(() => {
      expect(loadMoreSavedAction).toHaveBeenCalledWith("session-x", "cursor-p2");
    });
  });

  it("appends returned articles to the existing list", async () => {
    vi.mocked(loadMoreSavedAction).mockResolvedValueOnce({
      articles: [
        makeArticle({ id: "art-page2-a", title: "Page Two Alpha" }),
        makeArticle({ id: "art-page2-b", title: "Page Two Beta" }),
      ],
      nextCursor: null,
    });

    renderScreen(
      [makeArticle({ id: "art-page1", title: "Page One" })],
      "cursor-p2",
      "session-x"
    );

    await act(async () => {
      intersectCb?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });

    await waitFor(() => {
      expect(screen.getByText("Page Two Alpha")).toBeDefined();
    });
    expect(screen.getByText("Page One")).toBeDefined();
    expect(screen.getByText("Page Two Beta")).toBeDefined();
    expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
  });

  it("hides the sentinel when nextCursor becomes null after a load", async () => {
    vi.mocked(loadMoreSavedAction).mockResolvedValueOnce({
      articles: [makeArticle({ id: "art-last", title: "Last Page Item" })],
      nextCursor: null,
    });

    renderScreen([makeArticle({ id: "art-init" })], "cursor-final", "session-x");

    expect(screen.queryByTestId("saved-list-sentinel")).not.toBeNull();

    await act(async () => {
      intersectCb?.(
        [{ isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver
      );
    });

    await waitFor(() => {
      expect(screen.queryByTestId("saved-list-sentinel")).toBeNull();
    });
  });
});
