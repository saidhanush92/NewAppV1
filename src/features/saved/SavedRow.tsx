/* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
"use client";

import React from "react";
import type { NormalizedArticle } from "@shared-types";

interface SavedRowProps {
  article: NormalizedArticle;
  onUnsave: (articleId: string) => void;
  onTap: (articleId: string) => void;
}

export function SavedRow({
  article,
  onUnsave,
  onTap,
}: SavedRowProps): React.ReactElement {
  function handleRowClick(): void {
    onTap(article.id);
  }

  function handleUnsaveClick(e: React.MouseEvent): void {
    e.stopPropagation();
    onUnsave(article.id);
  }

  return (
    <article
      data-testid="saved-row"
      className="saved-row"
      role="listitem"
      onClick={handleRowClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          handleRowClick();
        }
      }}
      tabIndex={0}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span
          style={{
            fontFamily: "var(--font-body)",
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: "var(--muted)",
          }}
        >
          {article.topic}
        </span>
        <h2 className="saved-headline">{article.title}</h2>
      </div>
      <button
        data-testid="unsave-button"
        className="unsave-btn"
        onClick={handleUnsaveClick}
        type="button"
        aria-label="Remove from saved"
      >
        Unsave
      </button>
    </article>
  );
}
