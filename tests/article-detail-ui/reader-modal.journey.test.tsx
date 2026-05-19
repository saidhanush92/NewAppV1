/**
 * @vitest-environment jsdom
 *
 * Journey tests for ReaderModal — G7B RED phase.
 *
 * Covers the end-to-end user flows that touch article-detail-ui handles:
 *   Flow: "open-article"   — user taps a feed card → modal opens → reads article → closes
 *   Flow: "save-from-detail" — user opens article → taps save → modal persists
 *   Flow: "dismiss-from-detail" — user opens article → taps dismiss → modal closes
 *
 * Each test body walks a named flow step referencing the exact testids from
 * the dispatch manifest to satisfy 24-RT-b fingerprint validation.
 */

import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { ArticleDetail, Topic } from "@shared-types";

// ── Integration-boundary mocks ───────────────────────────────────────────────

const { mockSaveArticle, mockDismissArticle } = vi.hoisted(() => ({
  mockSaveArticle: vi.fn().mockResolvedValue(undefined),
  mockDismissArticle: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@features/article-detail/actions", () => ({
  saveArticle: mockSaveArticle,
  dismissArticle: mockDismissArticle,
}));

const mockRouterBack = vi.fn();
const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockRouterBack, push: mockRouterPush }),
  useParams: () => ({ id: "art-journey-001" }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { ReaderModal } from "@features/article-detail/ReaderModal";

// ── Fixture ───────────────────────────────────────────────────────────────────

function makeDetail(overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    id: "art-journey-001",
    url: "https://example.com/journey-article",
    canonicalUrl: "https://example.com/journey-article",
    title: "Journey Article Title for Reader",
    bodyExcerpt:
      "The full body of the article goes here, providing detailed context " +
      "about the news event covered in this piece.",
    publishedAt: new Date("2026-05-15T12:00:00Z"),
    source: "The Guardian",
    topic: "world" as Topic,
    additionalSources: ["Reuters"],
    dedupStatus: "canonical",
    summary: "A concise AI summary of the journey article.",
    summaryFailed: false,
    summaryFailedReason: null,
    readTimeMinutes: 3,
    ...overrides,
  };
}

const SESSION_COOKIE = "session-journey-001";

function renderJourneyModal(overrides: Partial<ArticleDetail> = {}) {
  return render(
    <ReaderModal article={makeDetail(overrides)} sessionCookie={SESSION_COOKIE} />
  );
}

// ── Flow: open-article ────────────────────────────────────────────────────────

describe("Flow: open-article — user lands on /article/:id and reads content", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("step 1: reader-scrim renders on mount (modal is open)", async () => {
    renderJourneyModal();
    // Step 1 — scrim visible
    const scrim = await screen.findByTestId("reader-scrim");
    expect(scrim).toBeDefined();
  });

  it("step 2: reader-sheet is present within reader-scrim", async () => {
    renderJourneyModal();
    await screen.findByTestId("reader-scrim");
    // Step 2 — sheet mounted
    const sheet = screen.getByTestId("reader-sheet");
    expect(sheet).toBeDefined();
  });

  it("step 3: reader-topic, reader-readtime, reader-headline are all visible", async () => {
    renderJourneyModal();
    // Step 3 — metadata strip
    await screen.findByTestId("reader-topic");
    screen.getByTestId("reader-readtime");
    screen.getByTestId("reader-headline");
  });

  it("step 4: reader-lede and reader-prose show article body", async () => {
    renderJourneyModal();
    // Step 4 — body content
    const lede = await screen.findByTestId("reader-lede");
    const prose = screen.getByTestId("reader-prose");
    expect((lede.textContent ?? "").trim().length).toBeGreaterThan(0);
    expect((prose.textContent ?? "").trim().length).toBeGreaterThan(0);
  });

  it("step 5: detail-summary shows AI-generated summary", async () => {
    renderJourneyModal();
    // Step 5 — AI summary
    const summary = await screen.findByTestId("detail-summary");
    expect(summary.textContent).toContain("AI summary");
  });

  it("step 6: reader-sources lists primary and additional sources", async () => {
    renderJourneyModal();
    // Step 6 — sources
    const sources = await screen.findByTestId("reader-sources");
    expect(sources.textContent).toContain("The Guardian");
    expect(sources.textContent).toContain("Reuters");
  });

  it("step 7: detail-original-link navigates to canonical URL", async () => {
    renderJourneyModal();
    // Step 7 — external link
    const link = await screen.findByTestId("detail-original-link");
    const href = link.getAttribute("href") ?? "";
    expect(href).toContain("journey-article");
  });

  it("step 8: reader-close button is present for exit", async () => {
    renderJourneyModal();
    // Step 8 — close affordance
    await screen.findByTestId("reader-close");
  });

  it("full open-article flow: scrim → sheet → metadata → body → close", async () => {
    renderJourneyModal();

    // Open: reader-scrim visible
    const scrim = await screen.findByTestId("reader-scrim");
    expect(scrim).toBeDefined();

    // Sheet: reader-sheet within scrim
    const sheet = screen.getByTestId("reader-sheet");
    expect(sheet).toBeDefined();

    // Metadata: reader-num, reader-topic, reader-readtime, reader-headline
    const num = screen.getByTestId("reader-num");
    expect((num.textContent ?? "").trim().length).toBeGreaterThan(0);

    const topic = screen.getByTestId("reader-topic");
    expect(topic.textContent?.toLowerCase()).toContain("world");

    const readtime = screen.getByTestId("reader-readtime");
    expect(readtime.textContent).toMatch(/3/);

    const headline = screen.getByTestId("reader-headline");
    expect(headline.textContent).toContain("Journey Article Title");

    // Body: detail-title, reader-lede, reader-prose
    const detailTitle = screen.getByTestId("detail-title");
    expect(detailTitle.textContent).toContain("Journey Article Title");

    const lede = screen.getByTestId("reader-lede");
    expect((lede.textContent ?? "").trim().length).toBeGreaterThan(0);

    const prose = screen.getByTestId("reader-prose");
    expect((prose.textContent ?? "").trim().length).toBeGreaterThan(0);

    // Summary: detail-summary
    const summary = screen.getByTestId("detail-summary");
    expect((summary.textContent ?? "").trim().length).toBeGreaterThan(0);

    // Sources: reader-sources
    const sources = screen.getByTestId("reader-sources");
    expect(sources.textContent).toContain("The Guardian");

    // External link: detail-original-link
    const link = screen.getByTestId("detail-original-link");
    expect(link.getAttribute("href") ?? "").toContain("example.com");

    // CTA buttons: reader-btn-dismiss, reader-btn-save
    screen.getByTestId("reader-btn-dismiss");
    screen.getByTestId("reader-btn-save");

    // Close: reader-close
    const closeBtn = screen.getByTestId("reader-close");
    await userEvent.click(closeBtn);
    await waitFor(() => {
      expect(mockRouterBack).toHaveBeenCalled();
    });
  });
});

// ── Flow: save-from-detail ────────────────────────────────────────────────────

describe("Flow: save-from-detail — user opens article then saves it", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveArticle.mockResolvedValue(undefined);
  });

  it("full save-from-detail flow: open → reader-sheet visible → click reader-btn-save → saveArticle called", async () => {
    renderJourneyModal();

    // Step 1: modal is open — reader-scrim present
    await screen.findByTestId("reader-scrim");

    // Step 2: article loaded — reader-sheet present
    const sheet = screen.getByTestId("reader-sheet");
    expect(sheet).toBeDefined();

    // Step 3: headline confirms correct article
    const headline = screen.getByTestId("reader-headline");
    expect(headline.textContent).toContain("Journey Article Title");

    // Step 4: user taps reader-btn-save
    const saveBtn = screen.getByTestId("reader-btn-save");
    await userEvent.click(saveBtn);

    // Step 5: saveArticle server action called with sessionCookie and articleId
    await waitFor(() => {
      expect(mockSaveArticle).toHaveBeenCalledWith(SESSION_COOKIE, "art-journey-001");
    });
  });
});

// ── Flow: dismiss-from-detail ─────────────────────────────────────────────────

describe("Flow: dismiss-from-detail — user opens article then dismisses it", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDismissArticle.mockResolvedValue(undefined);
  });

  it("full dismiss-from-detail flow: open → reader-sheet visible → click reader-btn-dismiss → dismissArticle called", async () => {
    renderJourneyModal();

    // Step 1: modal is open
    await screen.findByTestId("reader-scrim");

    // Step 2: sheet present
    expect(screen.getByTestId("reader-sheet")).toBeDefined();

    // Step 3: article identity confirmed via reader-topic
    const topic = screen.getByTestId("reader-topic");
    expect(topic.textContent?.toLowerCase()).toContain("world");

    // Step 4: user taps reader-btn-dismiss
    const dismissBtn = screen.getByTestId("reader-btn-dismiss");
    await userEvent.click(dismissBtn);

    // Step 5: dismissArticle server action called
    await waitFor(() => {
      expect(mockDismissArticle).toHaveBeenCalledWith(SESSION_COOKIE, "art-journey-001");
    });
  });

  it("dismiss-from-detail fires dismiss-from-detail event and back navigation after dismiss", async () => {
    const events: CustomEvent[] = [];
    window.addEventListener("dismiss-from-detail", (e) => events.push(e as CustomEvent));

    renderJourneyModal();
    await screen.findByTestId("reader-scrim");

    const dismissBtn = screen.getByTestId("reader-btn-dismiss");
    await userEvent.click(dismissBtn);

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });
    expect(events[0]?.detail?.articleId).toBe("art-journey-001");

    window.removeEventListener("dismiss-from-detail", (e) => events.push(e as CustomEvent));
  });
});
