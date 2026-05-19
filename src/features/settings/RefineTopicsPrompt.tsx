"use client";

import React from "react";
import type { TopicRageRate } from "@shared-types";

const RAGE_DISMISS_THRESHOLD = 0.30;

interface RefineTopicsPromptProps {
  rageDismissRates: TopicRageRate[];
  visible: boolean;
  onDismiss?: () => void;
}

export function RefineTopicsPrompt({
  rageDismissRates,
  visible,
  onDismiss,
}: RefineTopicsPromptProps) {
  const hasHighRageRate = rageDismissRates.some(
    (r) => r.rageRate >= RAGE_DISMISS_THRESHOLD
  );

  if (!visible || !hasHighRageRate) {
    return null;
  }

  return (
    <div data-testid="refine-prompt" className="set-refine" role="alert">
      <span className="set-refine-title">Refine your interests?</span>
      <p className="set-refine-body">
        Some topics may not match your preferences. Adjust your topics below —
        your feed will update on the next visit.
      </p>
      <button
        data-testid="refine-prompt-dismiss"
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        style={{
          alignSelf: "flex-start",
          background: "transparent",
          border: "1px solid var(--signal)",
          color: "var(--signal-ink)",
          padding: "6px 12px",
          borderRadius: 3,
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: "0.14em",
          textTransform: "uppercase",
          cursor: "pointer",
        }}
      >
        Dismiss
      </button>
    </div>
  );
}
