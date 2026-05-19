"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { NormalizedArticle } from "@shared-types";
import { unsaveArticleAction, loadMoreSavedAction } from "./actions";
import { SavedRow } from "./SavedRow";
import { SavedListSentinel } from "./SavedListSentinel";
import "./saved.css";

interface SavedListScreenProps {
  initialArticles: NormalizedArticle[];
  nextCursor: string | null;
  sessionCookie: string;
}

export function SavedListScreen({
  initialArticles,
  nextCursor: initialNextCursor,
  sessionCookie,
}: SavedListScreenProps): React.ReactElement {
  const router = useRouter();
  const [articles, setArticles] = useState<NormalizedArticle[]>(initialArticles);
  const [nextCursor, setNextCursor] = useState<string | null>(initialNextCursor);
  const [isLoading, setIsLoading] = useState(false);

  const handleSentinelIntersect = useCallback(async (): Promise<void> => {
    if (!nextCursor || isLoading) return;

    setIsLoading(true);
    try {
      const result = await loadMoreSavedAction(sessionCookie, nextCursor);
      if (result.articles.length > 0) {
        setArticles((prev) => [...prev, ...result.articles]);
      }
      setNextCursor(result.nextCursor);
    } catch {
      // Swallow pagination errors — existing list stays intact
    } finally {
      setIsLoading(false);
    }
  }, [nextCursor, isLoading, sessionCookie]);

  function handleUnsave(articleId: string): void {
    setArticles((prev) => prev.filter((a) => a.id !== articleId));
    void unsaveArticleAction(sessionCookie, articleId);
  }

  function handleRowTap(articleId: string): void {
    router.push(`/article/${articleId}`);
  }

  const showSentinel = nextCursor !== null;

  return (
    <div data-testid="screen-saved" className="saved-screen">
      <header className="saved-header">
        <h1 className="saved-title">Saved</h1>
        <span className="saved-count">
          {articles.length} saved · newest first
        </span>
      </header>

      <div
        data-testid="saved-list"
        className="saved-list"
        role="list"
        aria-label="Saved articles"
      >
        {articles.length === 0 && (
          <p className="saved-empty">No saved articles yet.</p>
        )}
        {articles.map((article) => (
          <SavedRow
            key={article.id}
            article={article}
            onUnsave={handleUnsave}
            onTap={handleRowTap}
          />
        ))}
        {showSentinel && (
          <SavedListSentinel
            onIntersect={() => {
              void handleSentinelIntersect();
            }}
          />
        )}
      </div>
    </div>
  );
}
