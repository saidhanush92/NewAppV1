/* global window, localStorage, setTimeout, clearTimeout */
"use client";

import React, { useState, useRef } from "react";
import type { FeedPage, NormalizedArticle, Topic } from "../../shared-types";
import {
  saveArticleFromFeed,
  dismissArticleFromFeed,
  undoDismissArticle,
} from "./actions";
import { useRouter } from "next/navigation";
import { FeedCard } from "./FeedCard";
import "./feed.css";

interface FeedPageWithEmptyReason extends FeedPage {
  emptyReason?: "no-articles-for-topics" | "all-swiped";
}

interface SwipeDeckProps {
  initialFeed: FeedPageWithEmptyReason;
  userId: string;
  sessionCookie: string;
  prefs: { onboardingComplete: boolean; topics: Topic[] | null };
  firstVisit: boolean;
  onPrefetchNeeded?: (cursor: string | null) => Promise<FeedPage>;
  fetchCandidates?: (cursor: string | null) => Promise<FeedPage>;
}

const GRACE_MS = 5000;
const OVERLAY_AUTO_DISMISS_MS = 3000;
const PREFETCH_THRESHOLD = 3;
const RAGE_WINDOW_MS = 5000;
const RAGE_COUNT = 3;
const PREFETCH_AUTO_RETRY_MS = 2000;


function readLocalStorageFlag(): boolean {
  if (typeof window === "undefined") return false;
  return !!localStorage.getItem("feedUi.gestureOverlayShown");
}

function setLocalStorageFlag(): void {
  if (typeof window !== "undefined") {
    localStorage.setItem("feedUi.gestureOverlayShown", "true");
  }
}

/** Fire-and-forget a possibly-undefined return value safely. */
function fireAndForget(p: unknown): void {
  if (p && typeof (p as Promise<unknown>).catch === "function") {
    (p as Promise<unknown>).catch(() => {
      // swallow server errors — UI already advanced
    });
  }
}

export function SwipeDeck({
  initialFeed,
  sessionCookie,
  prefs,
  firstVisit,
  onPrefetchNeeded,
  fetchCandidates,
}: SwipeDeckProps) {
  const router = useRouter();

  const [cards, setCards] = useState<NormalizedArticle[]>(initialFeed.items);
  const [nextCursor, setNextCursor] = useState<string | null>(
    initialFeed.nextCursor
  );

  // null = no pending undo; string = articleId with pending undo grace
  const [undoArticleId, setUndoArticleId] = useState<string | null>(null);

  const [showOnboardingBanner, setShowOnboardingBanner] = useState(
    !prefs.onboardingComplete
  );

  const initialOverlay =
    firstVisit && prefs.onboardingComplete && !readLocalStorageFlag();
  const [showGestureOverlay, setShowGestureOverlay] = useState(initialOverlay);

  const [prefetchError, setPrefetchError] = useState(false);
  const [prefetchRetryCount, setPrefetchRetryCount] = useState(0);

  // Tracks the latest cards array synchronously so that rapid sequential
  // action handlers (e.g. multiple dismissals batched inside act()) always
  // operate on the most-recently-scheduled array, not on stale closure state.
  const pendingCardsRef = useRef<NormalizedArticle[]>(initialFeed.items);

  const prefetchTriggeredRef = useRef(false);
  const prefetchRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const dismissTimestampsRef = useRef<number[]>([]);
  const undoGraceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overlayDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDismissedArticleRef = useRef<NormalizedArticle | null>(null);
  // Schedule overlay auto-dismiss timer on first render when overlay is shown
  const overlayTimerStartedRef = useRef(false);
  if (showGestureOverlay && !overlayTimerStartedRef.current) {
    overlayTimerStartedRef.current = true;
    overlayDismissTimerRef.current = setTimeout(() => {
      setShowGestureOverlay(false);
      setLocalStorageFlag();
      overlayDismissTimerRef.current = null;
    }, OVERLAY_AUTO_DISMISS_MS);
  }

  const onPrefetchNeededRef = useRef(onPrefetchNeeded);
  const fetchCandidatesRef = useRef(fetchCandidates);
  onPrefetchNeededRef.current = onPrefetchNeeded;
  fetchCandidatesRef.current = fetchCandidates;
  const nextCursorRef = useRef(nextCursor);
  nextCursorRef.current = nextCursor;

  function dismissOverlay() {
    if (overlayDismissTimerRef.current) {
      clearTimeout(overlayDismissTimerRef.current);
      overlayDismissTimerRef.current = null;
    }
    setShowGestureOverlay(false);
    setLocalStorageFlag();
  }

  function triggerPrefetch(cursor: string | null) {
    if (cursor === null) return;
    if (prefetchTriggeredRef.current) return;
    prefetchTriggeredRef.current = true;

    window.dispatchEvent(
      new CustomEvent("feed:prefetch-needed", { detail: { cursor } })
    );

    const fetcher = onPrefetchNeededRef.current ?? fetchCandidatesRef.current;
    if (!fetcher) return;

    const fetchResult = fetcher(cursor);
    // Guard against a fetcher that returns undefined (e.g. a bare vi.fn() mock).
    if (!fetchResult || typeof fetchResult.then !== "function") return;

    fetchResult
      .then((page) => {
        setCards((prev) => [...prev, ...page.items]);
        setNextCursor(page.nextCursor);
        setPrefetchError(false);
        setPrefetchRetryCount(0);
        prefetchTriggeredRef.current = false;
      })
      .catch(() => {
        setPrefetchError(true);
        setPrefetchRetryCount(0);
        scheduleRetry(cursor);
      });
  }

  function scheduleRetry(cursor: string | null) {
    if (prefetchRetryTimerRef.current) {
      clearTimeout(prefetchRetryTimerRef.current);
    }
    prefetchRetryTimerRef.current = setTimeout(() => {
      const fetcher =
        fetchCandidatesRef.current ?? onPrefetchNeededRef.current;
      if (!fetcher || cursor === null) return;
      fetcher(cursor)
        .then((page) => {
          setCards((prev) => [...prev, ...page.items]);
          setNextCursor(page.nextCursor);
          setPrefetchError(false);
          setPrefetchRetryCount(0);
          prefetchTriggeredRef.current = false;
        })
        .catch(() => {
          setPrefetchRetryCount((c) => c + 1);
        });
    }, PREFETCH_AUTO_RETRY_MS);
  }

  function advanceCard(nextCards: NormalizedArticle[]) {
    // Update the ref synchronously so that the NEXT handler invocation
    // (before a re-render) reads the correct card array, even when multiple
    // handlers are batched inside a single React act() flush.
    pendingCardsRef.current = nextCards;
    setCards(nextCards);
    if (showOnboardingBanner) setShowOnboardingBanner(false);
    if (showGestureOverlay) dismissOverlay();
    if (nextCards.length < PREFETCH_THRESHOLD) {
      triggerPrefetch(nextCursorRef.current);
    }
  }

  function handleSave() {
    // Read from the ref so sequential calls inside one act() see the latest cards.
    const currentCards = pendingCardsRef.current;
    const top = currentCards[0];
    if (!top) return;
    // Cancel pending undo grace if any
    if (undoGraceTimerRef.current) {
      clearTimeout(undoGraceTimerRef.current);
      undoGraceTimerRef.current = null;
    }
    setUndoArticleId(null);
    fireAndForget(saveArticleFromFeed(sessionCookie, top.id));
    advanceCard(currentCards.slice(1));
  }

  function handleDismiss() {
    // Read from the ref so sequential calls inside one act() see the latest cards.
    const currentCards = pendingCardsRef.current;
    const top = currentCards[0];
    if (!top) return;

    fireAndForget(dismissArticleFromFeed(sessionCookie, top.id));

    // Rage-dismiss detection
    const now = Date.now();
    const timestamps = [...dismissTimestampsRef.current, now].filter(
      (t) => now - t <= RAGE_WINDOW_MS
    );
    dismissTimestampsRef.current = timestamps;

    if (timestamps.length >= RAGE_COUNT) {
      const deltaMs = now - (timestamps[0] ?? now);
      window.dispatchEvent(
        new CustomEvent("feed:rage-dismiss", {
          detail: { articleId: top.id, deltaMs, topic: top.topic },
        })
      );
      dismissTimestampsRef.current = [];
    }

    // Capture dismissed article for undo restoration
    lastDismissedArticleRef.current = top;

    // Start undo grace: cancel any previous timer, set new undoArticleId, start new timer
    if (undoGraceTimerRef.current) {
      clearTimeout(undoGraceTimerRef.current);
    }
    setUndoArticleId(top.id);
    undoGraceTimerRef.current = setTimeout(() => {
      setUndoArticleId(null);
      lastDismissedArticleRef.current = null;
      undoGraceTimerRef.current = null;
    }, GRACE_MS);
    advanceCard(currentCards.slice(1));
  }

  function handleUndo() {
    if (!undoArticleId) return;
    const articleId = undoArticleId;
    const restoredArticle = lastDismissedArticleRef.current;
    // Cancel the grace timer before clearing state
    if (undoGraceTimerRef.current) {
      clearTimeout(undoGraceTimerRef.current);
      undoGraceTimerRef.current = null;
    }
    setUndoArticleId(null);
    lastDismissedArticleRef.current = null;
    if (restoredArticle) {
      const nextCards = [restoredArticle, ...pendingCardsRef.current];
      pendingCardsRef.current = nextCards;
      setCards(nextCards);
    }
    fireAndForget(undoDismissArticle(sessionCookie, articleId));
  }

  function handleOpen() {
    const top = cards[0];
    if (!top) return;
    router.push(`/article/${top.id}`);
  }

  function handleCardClick() {
    const top = cards[0];
    if (!top) return;
    router.push(`/article/${top.id}`);
  }

  // ── Empty states ─────────────────────────────────────────────────────────────
  if (cards.length === 0 && !undoArticleId) {
    const emptyReason = initialFeed.emptyReason;
    if (emptyReason === "all-swiped") {
      return (
        <div data-testid="feed-all-caught-up" className="feed-empty">
          <span>You&apos;re all caught up.</span>
          <small>Refresh to reload the morning edition</small>
        </div>
      );
    }
    return (
      <div data-testid="feed-empty-state" className="feed-empty">
        <span>No stories match your topics.</span>
        <small>Broaden your interests in Settings</small>
        <button data-testid="empty-broaden-cta">Broaden your topics</button>
      </div>
    );
  }

  const top = cards[0];

  function handleDeckKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") {
      handleDismiss();
    } else if (e.key === "ArrowRight") {
      handleSave();
    }
  }

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      data-testid="swipe-deck"
      className="swipe-deck"
      role="application"
      aria-label="Article feed — arrow keys to save or dismiss"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      onKeyDown={handleDeckKeyDown}
    >
      {showOnboardingBanner && (
        <div
          data-testid="onboarding-banner"
          className="feed-onboarding-banner"
        >
          Complete your first swipe to get started!
        </div>
      )}

      {showGestureOverlay && (
        <div
          data-testid="onboarding-gesture-overlay"
          className="feed-gesture-overlay"
          role="button"
          tabIndex={0}
          onClick={dismissOverlay}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") dismissOverlay();
          }}
        />
      )}

      {prefetchError && (
        <div
          data-testid="prefetch-retry-banner"
          className="feed-prefetch-banner"
        >
          {prefetchRetryCount >= 1 ? "Connection issue" : "Loading more..."}
        </div>
      )}

      <span data-testid="deck-card-count" className="deck-card-count">
        {cards.length}
      </span>

      {top && (
        <>
          <div className="stage">
            <FeedCard article={top} onClick={handleCardClick} />
          </div>
          <div className="actions" aria-label="Card actions">
            <button
              data-testid="btn-save"
              className="ghost"
              data-action="save"
              onClick={handleSave}
            >
              <span>Save</span>
            </button>
            <button
              data-testid="btn-dismiss"
              className="ghost"
              data-action="dismiss"
              onClick={handleDismiss}
            >
              <span>Dismiss</span>
            </button>
            <button
              data-testid="btn-open"
              className="ghost"
              data-action="open"
              onClick={handleOpen}
            >
              <span>Open</span>
            </button>
          </div>
        </>
      )}

      {undoArticleId && (
        <div
          className="feed-undo-toast"
          data-handle="dismiss-undo-toast"
          data-testid="dismiss-undo-toast"
          role="status"
          aria-live="polite"
        >
          <span>Dismissed — Undo?</span>
          <button data-testid="btn-undo-dismiss" onClick={handleUndo}>
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
