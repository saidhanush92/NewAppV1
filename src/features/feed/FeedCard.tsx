"use client";

import React from "react";
import type { NormalizedArticle } from "../../shared-types";

interface FeedCardProps {
  article: NormalizedArticle;
  onClick?: () => void;
}

function formatRelativeTime(date: Date): string {
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffHours < 1) {
    return `${Math.max(diffMinutes, 1)} m ago`;
  }
  if (diffHours < 24) {
    return `${diffHours} h ago`;
  }
  return `${diffDays} d ago`;
}

function getSummaryText(article: NormalizedArticle): string {
  if (article.bodyExcerpt) return article.bodyExcerpt;
  if (article.summary) return article.summary;
  return "";
}

export function FeedCard({ article, onClick }: FeedCardProps) {
  const summaryText = getSummaryText(article);
  const allSources = [article.source, ...article.additionalSources];

  return (
    <article
      data-testid="feed-card"
      className="card"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") onClick?.();
      }}
    >
      <div className="card-topic-row">
        <span
          className="card-topic"
          data-testid="card-topic"
          data-topic={article.topic}
        >
          {article.topic}
        </span>
      </div>
      <h2 className="card-headline" data-testid="card-headline">
        {article.title}
      </h2>
      <p className="card-summary" data-testid="card-summary">
        {summaryText}
      </p>
      <div className="card-meta">
        <div className="card-source-row" data-testid="source-chain">
          {allSources.map((src, i) => (
            <span key={`${src}-${i}`} className="source-pill">
              {src}
            </span>
          ))}
          <time className="card-timestamp" data-testid="card-timestamp">
            {formatRelativeTime(article.publishedAt)}
          </time>
        </div>
      </div>
    </article>
  );
}
