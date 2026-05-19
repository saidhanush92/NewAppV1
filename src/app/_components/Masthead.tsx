"use client";

import React from "react";

export interface MastheadProps {
  date?: string;
  position?: string;
  title?: string;
}

function formatDate(d: Date): string {
  return d
    .toLocaleDateString("en-US", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    })
    .toUpperCase();
}

export function Masthead({ date, position, title }: MastheadProps) {
  const displayDate = date ?? formatDate(new Date());
  const displayPosition = position ?? "Top Stories";
  const displayTitle = title ?? "The Daily Brief";

  return (
    <header data-handle="masthead" className="masthead">
      <div>
        <div data-handle="masthead-date" className="masthead-date">
          {displayDate}
        </div>
        <h1 className="masthead-title" data-handle="brand">
          {displayTitle}
        </h1>
      </div>
      <div className="masthead-meta">
        <span className="dot" />
        <span>Live · auto-curated</span>
        <span>·</span>
        <span data-handle="masthead-position">{displayPosition}</span>
      </div>
    </header>
  );
}
