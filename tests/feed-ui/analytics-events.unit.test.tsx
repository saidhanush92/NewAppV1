/**
 * @vitest-environment jsdom
 *
 * Unit tests — SwipeDeck analytics event dispatch (F-9).
 *
 * AC coverage:
 *   AC-ANALYTICS-1       : rage-dismiss (3 dismisses within 5 s) fires
 *                          feed:rage-dismiss CustomEvent with {articleId, deltaMs}
 *   AC-TOPIC-FILTER-METRIC : per-topic dismiss rate tracking.
 *                            Scope note: SwipeDeck emits only the client-side
 *                            feed:rage-dismiss CustomEvent. No /api/events
 *                            endpoint exists in the current implementation —
 *                            topic-level metric emission is client-side only.
 *                            Tests here verify CustomEvent dispatch; a separate
 *                            analytics sink (POST /api/events) would require a
 *                            code-builder task before those tests can go GREEN.
 *
 * All AC-ANALYTICS-1 tests are expected GREEN (implementation exists in
 * SwipeDeck.handleDismiss).  AC-TOPIC-FILTER-METRIC tests checking per-topic
 * detail on the CustomEvent are expected RED — implementation does not yet
 * include topic in the rage-dismiss event detail.
 */

import React from "react";
import { render, screen, act } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import type { NormalizedArticle } from "@shared-types";

// ── Boundary mocks ────────────────────────────────────────────────────────────
vi.mock("@server/stores/saved", () => ({
  save: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("@server/stores/dismissed", () => ({
  dismiss: vi.fn().mockResolvedValue({ ok: true }),
  undoDismissWithinGrace: vi.fn().mockResolvedValue({ ok: true }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { SwipeDeck } from "@features/feed/SwipeDeck";

// ── Helpers ───────────────────────────────────────────────────────────────────
function makeArticle(id: string, topic: "tech" | "business" | "world" | "science" | "sports" = "tech"): NormalizedArticle {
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

// ── AC-ANALYTICS-1 — rage-dismiss detection ───────────────────────────────────
describe("AC-ANALYTICS-1 — rage-dismiss fires feed:rage-dismiss after 3 dismisses in 5 s", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("dispatches feed:rage-dismiss CustomEvent on the 3rd dismiss within 5 s", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("ae-001"),
            makeArticle("ae-002"),
            makeArticle("ae-003"),
            makeArticle("ae-004"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");

    await act(async () => { dismissBtn.click(); }); // dismiss 1
    await act(async () => { dismissBtn.click(); }); // dismiss 2
    await act(async () => { dismissBtn.click(); }); // dismiss 3 → rage

    window.removeEventListener("feed:rage-dismiss", handler);

    expect(receivedEvents).toHaveLength(1);
    expect(receivedEvents[0]!.type).toBe("feed:rage-dismiss");
  });

  it("feed:rage-dismiss event detail includes articleId of the rage-triggering card", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("ae-005"),
            makeArticle("ae-006"),
            makeArticle("ae-007"),
            makeArticle("ae-008"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    const detail = receivedEvents[0]!.detail as { articleId: string; deltaMs: number };
    // The 3rd dismiss triggers rage; articleId should be "ae-007" (3rd card)
    expect(detail.articleId).toBe("ae-007");
  });

  it("feed:rage-dismiss event detail includes deltaMs as a non-negative number", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("ae-009"),
            makeArticle("ae-010"),
            makeArticle("ae-011"),
            makeArticle("ae-012"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    const detail = receivedEvents[0]!.detail as { articleId: string; deltaMs: number };
    expect(typeof detail.deltaMs).toBe("number");
    expect(detail.deltaMs).toBeGreaterThanOrEqual(0);
  });

  it("does NOT fire feed:rage-dismiss for only 2 dismisses within the window", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [makeArticle("ae-013"), makeArticle("ae-014"), makeArticle("ae-015")],
          nextCursor: null,
          total: 3,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    expect(receivedEvents).toHaveLength(0);
  });

  it("does NOT fire feed:rage-dismiss when 3 dismisses span more than 5 s", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("ae-016"),
            makeArticle("ae-017"),
            makeArticle("ae-018"),
            makeArticle("ae-019"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });

    // Advance beyond the 5 s rage window before the next dismiss
    await act(async () => { vi.advanceTimersByTime(5001); });

    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    expect(receivedEvents).toHaveLength(0);
  });

  it("resets the rage counter after firing so subsequent rapid dismisses can re-trigger", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("ae-020"),
            makeArticle("ae-021"),
            makeArticle("ae-022"),
            makeArticle("ae-023"),
            makeArticle("ae-024"),
            makeArticle("ae-025"),
            makeArticle("ae-026"),
          ],
          nextCursor: null,
          total: 7,
        }}
        userId="user-ae"
        prefs={{ onboardingComplete: true, topics: ["tech"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");

    // First rage burst: dismisses 1-3
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    // Second rage burst: dismisses 4-6
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    // Two separate rage events should have fired
    expect(receivedEvents).toHaveLength(2);
  });
});

// ── AC-TOPIC-FILTER-METRIC — per-topic dismiss rate ───────────────────────────
describe("AC-TOPIC-FILTER-METRIC — rage-dismiss event includes topic for per-topic dismiss rate", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * SCOPE NOTE: SwipeDeck currently emits feed:rage-dismiss with only
   * {articleId, deltaMs} — no topic field. These tests are expected RED
   * until a code-builder task adds `topic` to the event detail.
   * If /api/events POSTing is needed, that also requires a code-builder task.
   */
  it("feed:rage-dismiss event detail includes topic of the dismissed card (RED — not yet implemented)", async () => {
    const receivedEvents: CustomEvent[] = [];
    const handler = (e: Event) => receivedEvents.push(e as CustomEvent);
    window.addEventListener("feed:rage-dismiss", handler);

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("tm-001", "business"),
            makeArticle("tm-002", "business"),
            makeArticle("tm-003", "business"),
            makeArticle("tm-004", "business"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-tm"
        prefs={{ onboardingComplete: true, topics: ["business"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });
    await act(async () => { dismissBtn.click(); });

    window.removeEventListener("feed:rage-dismiss", handler);

    const detail = receivedEvents[0]!.detail as { articleId: string; deltaMs: number; topic?: string };
    // Expect topic to be present in the event detail (RED until implemented)
    expect(detail.topic).toBe("business");
  });

  it("tracks per-topic dismiss rate independently across different topics", async () => {
    const techEvents: CustomEvent[] = [];
    const businessEvents: CustomEvent[] = [];

    window.addEventListener("feed:rage-dismiss", (e) => {
      const ev = e as CustomEvent;
      const detail = ev.detail as { topic?: string };
      if (detail.topic === "tech") techEvents.push(ev);
      if (detail.topic === "business") businessEvents.push(ev);
    });

    render(
      <SwipeDeck
        initialFeed={{
          items: [
            makeArticle("tm-010", "tech"),
            makeArticle("tm-011", "tech"),
            makeArticle("tm-012", "tech"),
            makeArticle("tm-013", "business"),
          ],
          nextCursor: null,
          total: 4,
        }}
        userId="user-tm"
        prefs={{ onboardingComplete: true, topics: ["tech", "business"] }}
        firstVisit={false}
      />
    );

    const dismissBtn = screen.getByTestId("btn-dismiss");
    await act(async () => { dismissBtn.click(); }); // tech
    await act(async () => { dismissBtn.click(); }); // tech
    await act(async () => { dismissBtn.click(); }); // tech → rage for tech

    // Rage event should carry topic=tech (RED until topic field added)
    expect(techEvents).toHaveLength(1);
    expect(businessEvents).toHaveLength(0);
  });
});
