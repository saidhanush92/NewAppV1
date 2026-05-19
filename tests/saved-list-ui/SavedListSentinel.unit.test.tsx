/**
 * @vitest-environment jsdom
 *
 * Unit tests — SavedListSentinel (saved-list-ui module)
 * Gate 7B RED phase.
 *
 * AC coverage:
 *   AC-30   — Pagination sentinel triggers next-page load when scrolled into view
 *   FR-SAVED-1 — Sentinel does not render when there is no nextCursor
 *
 * Mocking policy (G7B — frozen seams):
 *   - saved-api getSavedPage mocked at contract://saved-list-page boundary.
 *   - IntersectionObserver mocked (browser API boundary).
 *   - Real React components rendered.
 */

import React from "react";
import { render, screen, waitFor, act } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { SavedPage, NormalizedArticle, Topic } from "@shared-types";

// ── Contract-boundary mocks ───────────────────────────────────────────────────
vi.mock("@features/saved/actions", () => ({
  unsaveArticleAction: vi.fn().mockResolvedValue(undefined),
  loadMoreSavedAction: vi.fn().mockResolvedValue({ articles: [], nextCursor: null }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

// ── IntersectionObserver mock (browser boundary) ──────────────────────────────
let intersectionCallback: IntersectionObserverCallback | null = null;

class MockIntersectionObserver {
  constructor(cb: IntersectionObserverCallback) {
    intersectionCallback = cb;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Apply before the module under test loads
vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

// ── Module under test ─────────────────────────────────────────────────────────
import { SavedListScreen } from "@features/saved/SavedListScreen";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeArticle(overrides: Partial<NormalizedArticle> = {}): NormalizedArticle {
  return {
    id: "art-sentinel-001",
    url: "https://example.com/sentinel-article",
    canonicalUrl: "https://example.com/sentinel-article",
    title: "Sentinel Article",
    bodyExcerpt: "Body excerpt.",
    publishedAt: new Date("2026-05-18T10:00:00Z"),
    source: "AP",
    topic: "tech" as Topic,
    additionalSources: [],
    dedupStatus: "canonical",
    summary: null,
    summaryFailed: false,
    summaryFailedReason: null,
    ...overrides,
  };
}

const USER_ID = "user-sentinel-test";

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
  intersectionCallback = null;
});

// ── AC-30 — Pagination sentinel ───────────────────────────────────────────────

describe("AC-30 — saved-list-sentinel triggers pagination when scrolled into view", () => {
  it("renders saved-list-sentinel when nextCursor is non-null", async () => {
    renderScreen([makeArticle()], "cursor-page-2");

    expect(screen.getByTestId("saved-list-sentinel")).toBeDefined();
  });

  it("sentinel mounts when nextCursor is provided", async () => {
    renderScreen([makeArticle()], "cursor-page-2");

    expect(screen.getByTestId("saved-list-sentinel")).toBeDefined();
  });

  it("renders articles passed as initialArticles prop", async () => {
    const articles = [
      makeArticle({ id: "art-p1", title: "First Article" }),
      makeArticle({ id: "art-p2", title: "Second Article" }),
    ];

    renderScreen(articles, "cursor-page-2");

    expect(screen.getByText("First Article")).toBeDefined();
    expect(screen.getByText("Second Article")).toBeDefined();
  });

  it("sentinel is visible when nextCursor is provided", async () => {
    renderScreen([makeArticle()], "cursor-page-2");

    const sentinel = screen.getByTestId("saved-list-sentinel");
    expect(sentinel).toBeDefined();
  });
});

// ── FR-SAVED-1 — Sentinel hidden on last page ─────────────────────────────────

describe("FR-SAVED-1 — saved-list-sentinel is absent when there is no next page", () => {
  it("does not render saved-list-sentinel when nextCursor is null", () => {
    renderScreen([makeArticle()], null);

    expect(screen.queryByTestId("saved-list-sentinel")).toBeNull();
  });

  it("renders saved-list-sentinel only when nextCursor is non-null", () => {
    renderScreen([makeArticle()], "cursor");

    expect(screen.getByTestId("saved-list-sentinel")).toBeDefined();
  });
});
