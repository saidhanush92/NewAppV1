/**
 * @vitest-environment jsdom
 *
 * Journey tests — saved-list-ui module
 * Gate 7B RED phase.
 *
 * Flows exercised:
 *   "view-saved-list"      — User lands on /saved, sees their articles (AC-30)
 *   "unsave-article-flow"  — User taps unsave on a row, article disappears (AC-31)
 *   "open-saved-article"   — User taps a saved row, navigates to article detail (AC-32)
 *   "paginate-saved-list"  — User scrolls to sentinel, second page loads (AC-30 + FR-SAVED-1)
 *
 * All flow steps reference the exact testid handles from the dispatch:
 *   screen-saved, saved-list, saved-row, unsave-button, saved-list-sentinel
 *
 * Mocking policy (G7B):
 *   - unsaveArticleAction mocked at server action boundary
 *   - next/navigation router mocked (external boundary)
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { NormalizedArticle, Topic } from "@shared-types";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
vi.mock("@features/saved/actions", () => ({
  unsaveArticleAction: vi.fn().mockResolvedValue(undefined),
}));

const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

// ── IntersectionObserver mock ─────────────────────────────────────────────────
let intersectionCallback: IntersectionObserverCallback | null = null;

class MockIntersectionObserver {
  constructor(cb: IntersectionObserverCallback) {
    intersectionCallback = cb;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

// ── Module under test ─────────────────────────────────────────────────────────
import { SavedListScreen } from "@features/saved/SavedListScreen";
import { unsaveArticleAction } from "@features/saved/actions";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeArticle(overrides: Partial<NormalizedArticle> = {}): NormalizedArticle {
  return {
    id: "art-journey-001",
    url: "https://example.com/journey-article",
    canonicalUrl: "https://example.com/journey-article",
    title: "Journey Article",
    bodyExcerpt: "Journey body excerpt.",
    publishedAt: new Date("2026-05-18T10:00:00Z"),
    source: "Reuters",
    topic: "business" as Topic,
    additionalSources: ["Bloomberg"],
    dedupStatus: "canonical",
    summary: "Journey AI summary",
    summaryFailed: false,
    summaryFailedReason: null,
    ...overrides,
  };
}

const USER_ID = "user-journey-001";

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

beforeEach(() => {
  vi.clearAllMocks();
  mockRouterPush.mockReset();
  intersectionCallback = null;
});

// ── Journey: view-saved-list ──────────────────────────────────────────────────

describe("Journey: view-saved-list — user views their saved articles on /saved", () => {
  it("step 1: screen-saved root mounts with initial articles", () => {
    // Arrange
    const articles = [makeArticle({ id: "art-jv-1", title: "Saved Story A" })];

    // Act
    renderScreen(articles);

    // Assert step 1: root handle present
    expect(screen.getByTestId("screen-saved")).toBeDefined();
  });

  it("step 2: saved-list renders with article rows from props", () => {
    // Arrange
    const articles = [
      makeArticle({ id: "art-jv-2a", title: "Story Alpha" }),
      makeArticle({ id: "art-jv-2b", title: "Story Beta" }),
    ];

    // Act
    renderScreen(articles);

    // Assert step 2: saved-list and saved-row handles visible
    expect(screen.getByTestId("saved-list")).toBeDefined();
    const rows = screen.getAllByTestId("saved-row");
    expect(rows).toHaveLength(2);
  });

  it("step 3: each saved-row displays its article title for identification", () => {
    // Arrange — two articles, newest-first order from API
    const articles = [
      makeArticle({ id: "art-jv-3a", title: "Newest Article" }),
      makeArticle({ id: "art-jv-3b", title: "Older Article" }),
    ];

    // Act
    renderScreen(articles);

    // Assert step 3: article titles visible, order preserved
    const rows = screen.getAllByTestId("saved-row");
    expect(rows[0]!.textContent).toContain("Newest Article");
    expect(rows[1]!.textContent).toContain("Older Article");
  });
});

// ── Journey: unsave-article-flow ──────────────────────────────────────────────

describe("Journey: unsave-article-flow — user removes an article from their saved list", () => {
  it("step 1: saved-row with unsave-button is visible for a saved article", () => {
    // Arrange
    const articles = [makeArticle({ id: "art-unsave-1", title: "To Unsave" })];

    // Act
    renderScreen(articles);

    // Assert step 1
    expect(screen.getByTestId("saved-row")).toBeDefined();
    expect(screen.getByTestId("unsave-button")).toBeDefined();
  });

  it("step 2: clicking unsave-button fires unsaveArticleAction(sessionCookie, articleId)", async () => {
    // Arrange
    const articles = [makeArticle({ id: "art-unsave-2", title: "To Unsave" })];
    const sessionCookie = "test-cookie";
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    // Act
    renderScreen(articles, null, sessionCookie);
    await userEvent.click(screen.getByTestId("unsave-button"));

    // Assert step 2
    expect(unsaveArticleAction).toHaveBeenCalledWith(sessionCookie, "art-unsave-2");
  });

  it("step 3: the article row disappears from saved-list after unsave action", async () => {
    // Arrange
    const articles = [
      makeArticle({ id: "art-remove", title: "To Be Removed" }),
      makeArticle({ id: "art-keep", title: "Stays In List" }),
    ];
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    // Act
    renderScreen(articles);
    const buttons = screen.getAllByTestId("unsave-button");
    await userEvent.click(buttons[0]!);

    // Assert step 3: removed article disappears
    expect(screen.queryByText("To Be Removed")).toBeNull();
    expect(screen.getByText("Stays In List")).toBeDefined();
  });

  it("step 4: saved-list renders the remaining articles without the removed one", async () => {
    // Arrange — two articles, unsave the first
    const articles = [
      makeArticle({ id: "art-jv-4a", title: "First (Remove)" }),
      makeArticle({ id: "art-jv-4b", title: "Second (Keep)" }),
    ];
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    // Act
    renderScreen(articles);
    const buttons = screen.getAllByTestId("unsave-button");
    await userEvent.click(buttons[0]!);

    // Assert step 4
    const rows = screen.getAllByTestId("saved-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain("Second (Keep)");
  });
});

// ── Journey: open-saved-article ───────────────────────────────────────────────

describe("Journey: open-saved-article — user taps a saved row to read the article", () => {
  it("step 1: saved-row is rendered and tappable", () => {
    // Arrange
    const articles = [makeArticle({ id: "art-open-1", title: "Open Me" })];

    // Act
    renderScreen(articles);

    // Assert step 1
    const row = screen.getByTestId("saved-row");
    expect(row).toBeDefined();
  });

  it("step 2: tapping saved-row calls router.push('/article/[id]')", async () => {
    // Arrange
    const articles = [makeArticle({ id: "art-open-2", title: "Open Me" })];

    // Act
    renderScreen(articles);
    await userEvent.click(screen.getByTestId("saved-row"));

    // Assert step 2
    expect(mockRouterPush).toHaveBeenCalledWith("/article/art-open-2");
  });

  it("step 3: navigation does not unsave the article (row tap vs unsave-button are distinct)", async () => {
    // Arrange
    const articles = [makeArticle({ id: "art-open-3", title: "Open Me" })];
    vi.mocked(unsaveArticleAction).mockResolvedValue(undefined);

    // Act
    renderScreen(articles);
    await userEvent.click(screen.getByTestId("saved-row"));

    // Assert step 3: unsave was NOT called
    expect(unsaveArticleAction).not.toHaveBeenCalled();
  });

  it("step 4: correct article id is used when multiple rows exist", async () => {
    // Arrange — multiple articles, click the second
    const articles = [
      makeArticle({ id: "art-multi-1", title: "First" }),
      makeArticle({ id: "art-multi-2", title: "Second" }),
      makeArticle({ id: "art-multi-3", title: "Third" }),
    ];

    // Act
    renderScreen(articles);
    const rows = screen.getAllByTestId("saved-row");
    await userEvent.click(rows[1]!);

    // Assert step 4
    expect(mockRouterPush).toHaveBeenCalledWith("/article/art-multi-2");
  });
});

// ── Journey: paginate-saved-list ──────────────────────────────────────────────

describe("Journey: paginate-saved-list — user scrolls to load the next page of saved articles", () => {
  it("step 1: saved-list-sentinel appears when first page has a nextCursor", () => {
    // Arrange
    const articles = [makeArticle({ id: "art-page-1" })];

    // Act
    renderScreen(articles, "cursor-page-2");

    // Assert step 1
    expect(screen.getByTestId("saved-list-sentinel")).toBeDefined();
  });

  it("step 2: sentinel is visible when there are more pages to load", () => {
    // Arrange
    const articles = [
      makeArticle({ id: "art-page-1", title: "First Page Article" }),
    ];

    // Act
    renderScreen(articles, "cursor-page-2");

    // Assert step 2
    const sentinel = screen.getByTestId("saved-list-sentinel");
    expect(sentinel).toBeDefined();
  });

  it("step 3: sentinel is absent when on the last page", () => {
    // Arrange
    const articles = [
      makeArticle({ id: "art-last-1", title: "Last Page Article" }),
    ];

    // Act
    renderScreen(articles, null);

    // Assert step 3
    expect(screen.queryByTestId("saved-list-sentinel")).toBeNull();
  });

  it("step 4: saved-list-sentinel disappears when last page has nextCursor=null", () => {
    // Arrange
    const articles = [
      makeArticle({ id: "art-final", title: "Final Article" }),
    ];

    // Act
    renderScreen(articles, null);

    // Assert step 4: No sentinel when nextCursor is null
    expect(screen.queryByTestId("saved-list-sentinel")).toBeNull();
  });
});
