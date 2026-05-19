"use client";

import React, { useEffect, useRef } from "react";

interface SavedListSentinelProps {
  onIntersect: () => void;
}

/**
 * SavedListSentinel — IntersectionObserver-based pagination trigger.
 *
 * Renders a zero-height marker at the bottom of the saved list.
 * When the marker enters the viewport the onIntersect callback fires,
 * which causes the parent to load the next page.
 *
 * Only fires on isIntersecting === true to avoid duplicate requests
 * when the element leaves the viewport.
 */
export function SavedListSentinel({ onIntersect }: SavedListSentinelProps): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver((entries) => {
      const entry = entries[0];
      if (entry && entry.isIntersecting) {
        onIntersect();
      }
    });

    observer.observe(el);

    return () => {
      observer.unobserve(el);
      observer.disconnect();
    };
  }, [onIntersect]);

  return (
    <div
      data-testid="saved-list-sentinel"
      className="saved-sentinel"
      ref={ref}
    >
      · Loading more ·
    </div>
  );
}
