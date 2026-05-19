"use client";

/**
 * ReaderModal — article detail reader sheet.
 *
 * Public surface (Gate 7B contract):
 *   export { ReaderModal }
 *
 * Emitted events:
 *   save-from-detail(articleId)
 *   dismiss-from-detail(articleId)
 *   close-reader()
 *
 * Testids rendered:
 *   reader-scrim, reader-sheet, reader-close, reader-num, reader-topic,
 *   reader-readtime, reader-headline, detail-title, reader-lede,
 *   reader-prose, reader-sources, detail-summary, detail-original-link,
 *   reader-btn-dismiss, reader-btn-save
 */

import React, { useCallback, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import type { ArticleDetail } from "@shared-types";
import { saveArticle, dismissArticle } from "./actions";
import "./article-detail.css";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface ReaderModalProps {
  article: ArticleDetail;
  sessionCookie: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function dispatchCustomEvent(name: string, detail?: Record<string, unknown>): void {
  const event = new CustomEvent(name, { detail: detail ?? {} });
  globalThis.dispatchEvent(event);
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ReaderModal({
  article,
  sessionCookie,
}: ReaderModalProps): React.ReactElement {
  const router = useRouter();
  const [actionError, setActionError] = useState<string | null>(null);

  // Close handler
  const handleClose = useCallback((): void => {
    dispatchCustomEvent("close-reader");
    router.back();
  }, [router]);

  // Keyboard Escape closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    globalThis.document.addEventListener("keydown", onKeyDown);
    return () => {
      globalThis.document.removeEventListener("keydown", onKeyDown);
    };
  }, [handleClose]);

  // Scrim click — close only when clicking the scrim directly (not the sheet)
  const handleScrimClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>): void => {
      if (e.target === e.currentTarget) {
        handleClose();
      }
    },
    [handleClose]
  );

  // Save handler
  const handleSave = useCallback(async (): Promise<void> => {
    if (!article) return;
    try {
      await saveArticle(sessionCookie, article.id);
      dispatchCustomEvent("save-from-detail", { articleId: article.id });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Save failed";
      setActionError(message);
    }
  }, [sessionCookie, article]);

  // Dismiss handler
  const handleDismiss = useCallback(async (): Promise<void> => {
    if (!article) return;
    try {
      await dismissArticle(sessionCookie, article.id);
      dispatchCustomEvent("dismiss-from-detail", { articleId: article.id });
      router.back();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Dismiss failed";
      setActionError(message);
    }
  }, [sessionCookie, article, router]);

  // reader-close keyDown handler (Enter key)
  const handleCloseKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>): void => {
      if (e.key === "Enter") {
        handleClose();
      }
    },
    [handleClose]
  );

  // Scrim keyDown handler for a11y — Escape already handled by document listener
  const handleScrimKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>): void => {
      if (e.key === "Escape" && e.target === e.currentTarget) {
        handleClose();
      }
    },
    [handleClose]
  );

  return (
    <div
      data-testid="reader-scrim"
      className="reader-scrim"
      role="presentation"
      onClick={handleScrimClick}
      onKeyDown={handleScrimKeyDown}
    >
      {article && (
        <article data-testid="reader-sheet" className="reader-sheet">
          <button
            data-testid="reader-close"
            className="reader-close"
            onClick={handleClose}
            onKeyDown={handleCloseKeyDown}
            type="button"
            aria-label="Close reader"
          >
            Close
          </button>

          <header className="reader-head">
            <div className="reader-meta">
              <span data-testid="reader-num" className="reader-num">
                #{article.id.slice(0, 6)}
              </span>
              <span data-testid="reader-topic" className="reader-topic">
                {article.topic}
              </span>
              <span data-testid="reader-readtime">
                {article.readTimeMinutes} min read
              </span>
            </div>
            <h1
              data-testid="reader-headline"
              className="reader-headline"
            >
              {article.title}
            </h1>
            <span data-testid="detail-title" style={{ display: "none" }}>
              {article.title}
            </span>
          </header>

          <p data-testid="reader-lede" className="reader-lede">
            {article.bodyExcerpt}
          </p>

          <div data-testid="reader-prose" className="reader-prose">
            {article.bodyExcerpt}
          </div>

          {!article.summaryFailed && article.summary !== null && (
            <p data-testid="detail-summary" className="reader-summary">
              {article.summary}
            </p>
          )}

          <div data-testid="reader-sources" className="reader-sources">
            <span>{article.source}</span>
            {article.additionalSources.length > 0 && (
              <span>{article.additionalSources.join(", ")}</span>
            )}
          </div>

          <a
            data-testid="detail-original-link"
            className="reader-original"
            href={article.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Read original ↗
          </a>

          {actionError !== null && (
            <p role="alert" className="reader-error">
              {actionError}
            </p>
          )}

          <footer className="reader-foot">
            <button
              data-testid="reader-btn-dismiss"
              className="reader-btn reader-btn-dismiss"
              onClick={handleDismiss}
              type="button"
            >
              Dismiss
            </button>
            <button
              data-testid="reader-btn-save"
              className="reader-btn reader-btn-save"
              onClick={handleSave}
              type="button"
            >
              Save
            </button>
          </footer>
        </article>
      )}
    </div>
  );
}
