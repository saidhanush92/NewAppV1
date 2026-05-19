/**
 * @vitest-environment jsdom
 *
 * Unit tests — SwipeDeck keyboard navigation (AC-V3, F-6).
 *
 * AC-V3 mandates a mandatory surface baseline for keyboard nav:
 *   - ArrowLeft  on focused deck  → triggers dismiss (equivalent to left swipe)
 *   - ArrowRight on focused deck  → triggers save   (equivalent to right swipe)
 *   - Tab order: card → Save → Dismiss → Open → next card
 *   - Enter / Space on focused card → opens detail (router.push)
 *
 * Expected RED items (SwipeDeck does NOT yet handle arrow keys):
 *   - "ArrowLeft on swipe-deck dismisses top card"        → RED
 *   - "ArrowRight on swipe-deck saves top card"           → RED
 *   - "Tab order follows card → Save → Dismiss → Open"   → may be RED
 *
 * Enter/Space on FeedCard already calls onClick → router.push → GREEN.
 */

import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { NormalizedArticle } from "@shared-types";

// ── Boundary mocks ────────────────────────────────────────────────────────────
vi.mock("@server/stores/saved", () => ({
  save: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("@server/stores/dismissed", () => ({
  dismiss: vi.fn().mockResolvedValue({ ok: true }),
  undoDismissWithinGrace: vi.fn().mockResolvedValue({ ok: true }),
}));

const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

import { SwipeDeck } from "@features/feed/SwipeDeck";

// ── Shared fixture helpers ────────────────────────────────────────────────────
function makeArticle(id: string): NormalizedArticle {
  return {
    id,
    url: `https://example.com/${id}`,
    canonicalUrl: `https://example.com/${id}`,
    title: `Article ${id}`,
    bodyExcerpt: "Excerpt text",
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

function makeDeck(articles: NormalizedArticle[], extraProps = {}) {
  return render(
    <SwipeDeck
      initialFeed={{ items: articles, nextCursor: null, total: articles.length }}
      userId="user-kb-test"
      prefs={{ onboardingComplete: true, topics: ["tech"] }}
      firstVisit={false}
      {...extraProps}
    />
  );
}

describe("AC-V3 — keyboard navigation baseline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRouterPush.mockClear();
  });

  // ── Arrow key: dismiss ──────────────────────────────────────────────────────
  describe("ArrowLeft on swipe-deck dismisses top card", () => {
    it("removes the top card from the deck when ArrowLeft is pressed on swipe-deck", async () => {
      const articles = [makeArticle("kn-001"), makeArticle("kn-002")];
      makeDeck(articles);

      const deck = screen.getByTestId("swipe-deck");
      // Focus the deck container to receive key events
      deck.focus();

      const user = userEvent.setup();
      await user.keyboard("{ArrowLeft}");

      // After dismiss, card count decreases by 1
      const countEl = screen.getByTestId("deck-card-count");
      expect(countEl.textContent).toBe("1");
    });

    it("shows undo toast (btn-undo-dismiss) after ArrowLeft dismiss", async () => {
      const articles = [makeArticle("kn-003"), makeArticle("kn-004")];
      makeDeck(articles);

      const deck = screen.getByTestId("swipe-deck");
      deck.focus();

      const user = userEvent.setup();
      await user.keyboard("{ArrowLeft}");

      expect(screen.getByTestId("btn-undo-dismiss")).toBeInTheDocument();
    });
  });

  // ── Arrow key: save ─────────────────────────────────────────────────────────
  describe("ArrowRight on swipe-deck saves top card", () => {
    it("removes the top card from the deck when ArrowRight is pressed on swipe-deck", async () => {
      const articles = [makeArticle("kn-005"), makeArticle("kn-006")];
      makeDeck(articles);

      const deck = screen.getByTestId("swipe-deck");
      deck.focus();

      const user = userEvent.setup();
      await user.keyboard("{ArrowRight}");

      const countEl = screen.getByTestId("deck-card-count");
      expect(countEl.textContent).toBe("1");
    });

    it("does not show undo toast after ArrowRight save", async () => {
      const articles = [makeArticle("kn-007"), makeArticle("kn-008")];
      makeDeck(articles);

      const deck = screen.getByTestId("swipe-deck");
      deck.focus();

      const user = userEvent.setup();
      await user.keyboard("{ArrowRight}");

      expect(screen.queryByTestId("btn-undo-dismiss")).not.toBeInTheDocument();
    });
  });

  // ── Tab order ───────────────────────────────────────────────────────────────
  describe("Tab order: card → Save → Dismiss → Open", () => {
    it("focuses elements in card → btn-save → btn-dismiss → btn-open order via Tab", async () => {
      const articles = [makeArticle("kn-009"), makeArticle("kn-010")];
      makeDeck(articles);

      const user = userEvent.setup();

      // Start from document body and Tab through focusable elements
      const card = screen.getByTestId("feed-card");
      const saveBtn = screen.getByTestId("btn-save");
      const dismissBtn = screen.getByTestId("btn-dismiss");
      const openBtn = screen.getByTestId("btn-open");

      // All are in the DOM
      expect(card).toBeInTheDocument();
      expect(saveBtn).toBeInTheDocument();
      expect(dismissBtn).toBeInTheDocument();
      expect(openBtn).toBeInTheDocument();

      // Tab order validation: tabIndex values must ensure card comes before
      // action buttons, and buttons appear in Save → Dismiss → Open order.
      // We simulate Tab from body and check sequential focus sequence.
      card.focus();
      expect(document.activeElement).toBe(card);

      await user.tab();
      expect(document.activeElement).toBe(saveBtn);

      await user.tab();
      expect(document.activeElement).toBe(dismissBtn);

      await user.tab();
      expect(document.activeElement).toBe(openBtn);
    });
  });

  // ── Enter / Space on card opens detail ─────────────────────────────────────
  describe("Enter or Space on focused card navigates to article detail", () => {
    it("calls router.push with /article/:id when Enter is pressed on feed-card", async () => {
      const articles = [makeArticle("kn-011")];
      makeDeck(articles);

      const card = screen.getByTestId("feed-card");
      card.focus();

      const user = userEvent.setup();
      await user.keyboard("{Enter}");

      expect(mockRouterPush).toHaveBeenCalledWith("/article/kn-011");
    });

    it("calls router.push with /article/:id when Space is pressed on feed-card", async () => {
      const articles = [makeArticle("kn-012")];
      makeDeck(articles);

      const card = screen.getByTestId("feed-card");
      card.focus();

      const user = userEvent.setup();
      await user.keyboard(" ");

      expect(mockRouterPush).toHaveBeenCalledWith("/article/kn-012");
    });

    it("calls router.push with /article/:id when Enter is pressed on btn-open", async () => {
      const articles = [makeArticle("kn-013")];
      makeDeck(articles);

      const openBtn = screen.getByTestId("btn-open");
      openBtn.focus();

      const user = userEvent.setup();
      await user.keyboard("{Enter}");

      expect(mockRouterPush).toHaveBeenCalledWith("/article/kn-013");
    });
  });
});
