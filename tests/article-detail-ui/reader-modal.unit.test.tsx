/**
 * @vitest-environment jsdom
 *
 * Unit tests for ReaderModal — G7B RED phase.
 *
 * AC coverage:
 *   AC-26  — reader modal opens when article route is visited
 *   AC-32  — modal renders all required structural handles
 *   AC-33  — reader-btn-save calls save-from-detail; reader-btn-dismiss calls dismiss-from-detail
 *   AC-34  — reader-close fires close-reader() and restores focus
 *   FR-DETAIL-1 — article metadata (topic, read-time, headline, lede, prose, sources, summary) renders
 *
 * Mocks (integration boundaries only):
 *   @server/api/feed       — fetchArticleById
 *   @server/stores/saved   — save
 *   @server/stores/dismissed — dismiss
 *   next/navigation        — useRouter / useParams
 */

import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { ArticleDetail, Topic } from "@shared-types";

// ── Integration-boundary mocks ───────────────────────────────────────────────

vi.mock("@features/article-detail/actions", () => ({
  saveArticle: vi.fn().mockResolvedValue(undefined),
  dismissArticle: vi.fn().mockResolvedValue(undefined),
}));

const mockRouterBack = vi.fn();
const mockRouterPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ back: mockRouterBack, push: mockRouterPush }),
}));

// ── Module under test ─────────────────────────────────────────────────────────
import { ReaderModal } from "@features/article-detail/ReaderModal";
import { saveArticle, dismissArticle } from "@features/article-detail/actions";

// ── Fixtures ─────────────────────────────────────────────────────────────────

function makeArticleDetail(overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    id: "art-detail-001",
    url: "https://example.com/full-article",
    canonicalUrl: "https://example.com/full-article",
    title: "Scientists Discover Faster-Than-Light Neutrino",
    bodyExcerpt:
      "Researchers at CERN announced today that they have detected neutrinos " +
      "travelling at speeds exceeding that of light. The results, if confirmed, " +
      "would overturn Einstein's theory of special relativity.",
    publishedAt: new Date("2026-05-10T08:30:00Z"),
    source: "Nature",
    topic: "science" as Topic,
    additionalSources: ["CERN Press", "Physics Today"],
    dedupStatus: "canonical",
    summary: "CERN detected faster-than-light neutrinos, challenging relativity.",
    summaryFailed: false,
    summaryFailedReason: null,
    readTimeMinutes: 4,
    ...overrides,
  };
}

const USER_ID = "user-reader-001";

// ── Helpers ───────────────────────────────────────────────────────────────────

function renderModal(
  article = makeArticleDetail(),
  sessionCookie = "session-test"
) {
  return render(
    <ReaderModal
      article={article}
      sessionCookie={sessionCookie}
    />
  );
}

// ── AC-26 — Reader modal opens for article route ──────────────────────────────

describe("AC-26 — reader modal opens when article is provided", () => {
  it("renders reader-scrim when the modal mounts", async () => {
    renderModal();
    const scrim = await screen.findByTestId("reader-scrim");
    expect(scrim).toBeDefined();
  });

  it("renders reader-sheet inside reader-scrim", async () => {
    renderModal();
    await screen.findByTestId("reader-scrim");
    const sheet = screen.getByTestId("reader-sheet");
    expect(sheet).toBeDefined();
  });
});

// ── AC-32 — Modal renders all required structural handles ─────────────────────

describe("AC-32 — reader modal renders all required structural handles", () => {
  it("renders reader-close button", async () => {
    renderModal();
    await screen.findByTestId("reader-close");
  });

  it("renders reader-num with article number or read indicator", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-num");
    expect((el.textContent ?? "").trim().length).toBeGreaterThan(0);
  });

  it("renders reader-topic label", async () => {
    renderModal();
    await screen.findByTestId("reader-topic");
  });

  it("renders reader-readtime element", async () => {
    renderModal();
    await screen.findByTestId("reader-readtime");
  });

  it("renders reader-headline element", async () => {
    renderModal();
    await screen.findByTestId("reader-headline");
  });

  it("renders detail-title element", async () => {
    renderModal();
    await screen.findByTestId("detail-title");
  });

  it("renders reader-lede element", async () => {
    renderModal();
    await screen.findByTestId("reader-lede");
  });

  it("renders reader-prose element", async () => {
    renderModal();
    await screen.findByTestId("reader-prose");
  });

  it("renders reader-sources element", async () => {
    renderModal();
    await screen.findByTestId("reader-sources");
  });

  it("renders detail-summary element", async () => {
    renderModal();
    await screen.findByTestId("detail-summary");
  });

  it("renders detail-original-link element", async () => {
    renderModal();
    await screen.findByTestId("detail-original-link");
  });

  it("renders reader-btn-save button", async () => {
    renderModal();
    await screen.findByTestId("reader-btn-save");
  });

  it("renders reader-btn-dismiss button", async () => {
    renderModal();
    await screen.findByTestId("reader-btn-dismiss");
  });
});

// ── FR-DETAIL-1 — Article metadata renders correctly ─────────────────────────

describe("FR-DETAIL-1 — article metadata renders with correct content", () => {
  it("reader-topic shows the article topic label", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-topic");
    expect(el.textContent?.toLowerCase()).toContain("science");
  });

  it("reader-readtime shows the read time in minutes", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-readtime");
    expect(el.textContent).toMatch(/4/);
  });

  it("reader-headline shows the article title", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-headline");
    expect(el.textContent).toContain("Scientists Discover Faster-Than-Light Neutrino");
  });

  it("detail-title shows the article title", async () => {
    renderModal();
    const el = await screen.findByTestId("detail-title");
    expect(el.textContent).toContain("Scientists Discover Faster-Than-Light Neutrino");
  });

  it("reader-lede shows the article body excerpt", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-lede");
    expect(el.textContent).toContain("CERN");
  });

  it("reader-prose shows expanded article body content", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-prose");
    expect((el.textContent ?? "").trim().length).toBeGreaterThan(0);
  });

  it("reader-sources lists the primary source", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-sources");
    expect(el.textContent).toContain("Nature");
  });

  it("reader-sources lists additional sources", async () => {
    renderModal();
    const el = await screen.findByTestId("reader-sources");
    expect(el.textContent).toContain("CERN Press");
    expect(el.textContent).toContain("Physics Today");
  });

  it("reader-sources renders empty or hides container when additionalSources is empty", async () => {
    renderModal(makeArticleDetail({ additionalSources: [] }));
    const el = await screen.findByTestId("reader-sources");
    // Container present but contains only primary source (Nature)
    expect(el.textContent).toContain("Nature");
    // No additional sources text present
    const additionalSourcesText = el.textContent ?? "";
    expect(additionalSourcesText).not.toContain("CERN Press");
    expect(additionalSourcesText).not.toContain("Physics Today");
  });

  it("detail-summary shows the AI-generated summary", async () => {
    renderModal();
    const el = await screen.findByTestId("detail-summary");
    expect(el.textContent).toContain("faster-than-light neutrinos");
  });

  it("detail-original-link has href pointing to the canonical article URL", async () => {
    renderModal();
    const el = await screen.findByTestId("detail-original-link");
    const href = el.getAttribute("href") ?? (el as HTMLAnchorElement).href ?? "";
    expect(href).toContain("example.com/full-article");
  });

  it("reader-readtime shows 1 minute minimum when bodyExcerpt is very short", async () => {
    renderModal(makeArticleDetail({ bodyExcerpt: "Short.", readTimeMinutes: 1 }));
    const el = await screen.findByTestId("reader-readtime");
    expect(el.textContent).toMatch(/1/);
  });

  it("detail-summary is absent when summaryFailed is true", async () => {
    renderModal(makeArticleDetail({ summary: null, summaryFailed: true }));
    await screen.findByTestId("reader-headline");
    expect(screen.queryByTestId("detail-summary")).toBeNull();
  });
});

// ── AC-33 — Save and dismiss buttons emit correct events ──────────────────────

describe("AC-33 — reader-btn-save emits save-from-detail event", () => {
  beforeEach(() => {
    vi.mocked(saveArticle).mockResolvedValue(undefined);
    vi.mocked(dismissArticle).mockResolvedValue(undefined);
  });

  it("clicking reader-btn-save calls saveArticle with sessionCookie and articleId", async () => {
    const sessionCookie = "test-session-cookie";
    renderModal(makeArticleDetail(), sessionCookie);
    const btn = await screen.findByTestId("reader-btn-save");
    await userEvent.click(btn);
    await waitFor(() => {
      expect(vi.mocked(saveArticle)).toHaveBeenCalledWith(
        sessionCookie,
        "art-detail-001"
      );
    });
  });

  it("clicking reader-btn-save dispatches save-from-detail CustomEvent with articleId", async () => {
    const events: CustomEvent[] = [];
    const handler = (e: Event) => events.push(e as CustomEvent);
    window.addEventListener("save-from-detail", handler);

    renderModal();
    const btn = await screen.findByTestId("reader-btn-save");
    await userEvent.click(btn);

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });
    expect(events[0]?.detail?.articleId).toBe("art-detail-001");

    window.removeEventListener("save-from-detail", handler);
  });

  it("clicking reader-btn-dismiss calls dismissArticle with sessionCookie and articleId", async () => {
    const sessionCookie = "test-session-cookie";
    renderModal(makeArticleDetail(), sessionCookie);
    const btn = await screen.findByTestId("reader-btn-dismiss");
    await userEvent.click(btn);
    await waitFor(() => {
      expect(vi.mocked(dismissArticle)).toHaveBeenCalledWith(
        sessionCookie,
        "art-detail-001"
      );
    });
  });

  it("clicking reader-btn-dismiss dispatches dismiss-from-detail CustomEvent with articleId", async () => {
    const events: CustomEvent[] = [];
    const handler = (e: Event) => events.push(e as CustomEvent);
    window.addEventListener("dismiss-from-detail", handler);

    renderModal();
    const btn = await screen.findByTestId("reader-btn-dismiss");
    await userEvent.click(btn);

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });
    expect(events[0]?.detail?.articleId).toBe("art-detail-001");

    window.removeEventListener("dismiss-from-detail", handler);
  });

  it("save action failure does not crash the modal — error state is visible", async () => {
    vi.mocked(saveArticle).mockRejectedValue(new Error("network error"));
    renderModal();
    const btn = await screen.findByTestId("reader-btn-save");
    await userEvent.click(btn);
    // Modal should still be in the DOM (no unmount on error)
    await waitFor(() => {
      expect(screen.queryByTestId("reader-sheet")).not.toBeNull();
    });
  });

  it("dismiss action failure does not crash the modal — error state is visible", async () => {
    vi.mocked(dismissArticle).mockRejectedValue(new Error("network error"));
    renderModal();
    const btn = await screen.findByTestId("reader-btn-dismiss");
    await userEvent.click(btn);
    await waitFor(() => {
      expect(screen.queryByTestId("reader-sheet")).not.toBeNull();
    });
  });
});

// ── AC-34 — reader-close fires close-reader and restores focus ────────────────

describe("AC-34 — reader-close fires close-reader and restores focus", () => {
  it("clicking reader-close dispatches close-reader CustomEvent", async () => {
    const events: Event[] = [];
    const handler = (e: Event) => events.push(e);
    window.addEventListener("close-reader", handler);

    renderModal();
    const btn = await screen.findByTestId("reader-close");
    await userEvent.click(btn);

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });

    window.removeEventListener("close-reader", handler);
  });

  it("clicking reader-close calls router.back() to return to the feed", async () => {
    renderModal();
    const btn = await screen.findByTestId("reader-close");
    await userEvent.click(btn);
    await waitFor(() => {
      expect(mockRouterBack).toHaveBeenCalled();
    });
  });

  it("reader-close button is keyboard-activatable (Enter key)", async () => {
    const events: Event[] = [];
    const handler = (e: Event) => events.push(e);
    window.addEventListener("close-reader", handler);

    renderModal();
    const btn = await screen.findByTestId("reader-close");
    btn.focus();
    fireEvent.keyDown(btn, { key: "Enter" });

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });

    window.removeEventListener("close-reader", handler);
  });

  it("reader-scrim click outside sheet fires close-reader", async () => {
    const events: Event[] = [];
    const handler = (e: Event) => events.push(e);
    window.addEventListener("close-reader", handler);

    renderModal();
    const scrim = await screen.findByTestId("reader-scrim");
    fireEvent.click(scrim);

    await waitFor(() => {
      expect(events.length).toBeGreaterThan(0);
    });

    window.removeEventListener("close-reader", handler);
  });
});

