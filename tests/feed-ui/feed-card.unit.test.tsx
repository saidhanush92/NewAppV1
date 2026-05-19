/**
 * @vitest-environment jsdom
 *
 * Unit tests for FeedCard — G7A RED phase.
 * Verifies that all required data-handle attributes render with correct content.
 * AC coverage: AC-27 (card content)
 */

import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect } from "vitest";
import type { NormalizedArticle, Topic } from "@shared-types";

// ── Module under test ─────────────────────────────────────────────────────────
import { FeedCard } from "@features/feed/FeedCard";

// ── Fixture ───────────────────────────────────────────────────────────────────
function makeArticle(overrides: Partial<NormalizedArticle> = {}): NormalizedArticle {
  return {
    id: "art-card-001",
    url: "https://example.com/article",
    canonicalUrl: "https://example.com/article",
    title: "Breaking News Headline",
    bodyExcerpt: "This is the article summary excerpt shown on the card.",
    publishedAt: new Date("2026-05-18T09:00:00Z"),
    source: "Reuters",
    topic: "world" as Topic,
    additionalSources: ["AP", "BBC"],
    dedupStatus: "canonical",
    summary: "Short AI summary",
    summaryFailed: false,
    summaryFailedReason: null,
    ...overrides,
  };
}

// ── AC-27 — Card content handles ─────────────────────────────────────────────

describe("AC-27 — FeedCard renders all required data handles", () => {
  it("renders card-headline with article title", () => {
    render(<FeedCard article={makeArticle()} />);
    const el = screen.getByTestId("card-headline");
    expect(el.textContent).toBe("Breaking News Headline");
  });

  it("renders card-summary with bodyExcerpt", () => {
    render(<FeedCard article={makeArticle()} />);
    const el = screen.getByTestId("card-summary");
    expect(el.textContent).toContain("This is the article summary excerpt");
  });

  it("renders card-topic with the article topic", () => {
    render(<FeedCard article={makeArticle({ topic: "science" as Topic })} />);
    const el = screen.getByTestId("card-topic");
    expect(el.textContent?.toLowerCase()).toContain("science");
  });

  it("renders source-chain with primary source", () => {
    render(<FeedCard article={makeArticle()} />);
    const el = screen.getByTestId("source-chain");
    expect(el.textContent).toContain("Reuters");
  });

  it("renders source-chain listing additional sources", () => {
    render(<FeedCard article={makeArticle()} />);
    const el = screen.getByTestId("source-chain");
    // Both additional sources should appear
    expect(el.textContent).toContain("AP");
    expect(el.textContent).toContain("BBC");
  });

  it("renders card-timestamp with a non-empty time value", () => {
    render(<FeedCard article={makeArticle()} />);
    const el = screen.getByTestId("card-timestamp");
    // Should contain some representation of the date (not empty)
    expect((el.textContent ?? "").trim().length).toBeGreaterThan(0);
  });

  it("renders card-timestamp as relative time (e.g., '3 h ago')", () => {
    render(<FeedCard article={makeArticle({ publishedAt: new Date(Date.now() - 3 * 60 * 60 * 1000) })} />);
    const el = screen.getByTestId("card-timestamp");
    // Should match pattern like "3 h ago", "2 h ago", etc.
    expect(el.textContent).toMatch(/\d+\s*h\s*ago/i);
  });
});

describe("AC-27 — FeedCard edge cases", () => {
  it("renders card-summary using summary field when bodyExcerpt is empty", () => {
    render(
      <FeedCard
        article={makeArticle({ bodyExcerpt: "", summary: "Fallback AI summary" })}
      />
    );
    const el = screen.getByTestId("card-summary");
    expect(el.textContent).toContain("Fallback AI summary");
  });

  it("renders card-topic for every valid topic value", () => {
    const topics: Topic[] = ["tech", "business", "world", "science", "sports"];
    for (const topic of topics) {
      const { unmount } = render(<FeedCard article={makeArticle({ topic })} />);
      const el = screen.getByTestId("card-topic");
      expect(el.textContent?.toLowerCase()).toContain(topic);
      unmount();
    }
  });

  it("renders source-chain with just primary source when additionalSources is empty", () => {
    render(
      <FeedCard article={makeArticle({ additionalSources: [] })} />
    );
    const el = screen.getByTestId("source-chain");
    expect(el.textContent).toContain("Reuters");
  });
});

describe("FeedCard — empty state handling", () => {
  it("renders without crash when summaryFailed=true, bodyExcerpt='', and summary=null", () => {
    render(
      <FeedCard
        article={makeArticle({
          summaryFailed: true,
          bodyExcerpt: "",
          summary: null
        })}
      />
    );

    // Should render card-summary testid without crashing (empty or fallback acceptable)
    expect(screen.getByTestId("card-summary")).toBeDefined();
  });
});
