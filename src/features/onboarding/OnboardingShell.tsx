"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { saveInitialTopics } from "@server/actions/userPrefs";
import { OnboardingTopicGrid } from "./OnboardingTopicGrid";
import "./onboarding.css";

interface OnboardingShellProps {
  userId: string;
}

export function OnboardingShell({
  userId,
}: OnboardingShellProps): React.ReactElement {
  const router = useRouter();
  const [selectedTopics, setSelectedTopics] = useState<ReadonlySet<string>>(
    new Set()
  );
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleToggle = useCallback((topicId: string) => {
    setSelectedTopics((prev) => {
      const next = new Set(prev);
      if (next.has(topicId)) {
        next.delete(topicId);
      } else {
        next.add(topicId);
      }
      return next;
    });
  }, []);

  const handleContinue = useCallback(async () => {
    if (selectedTopics.size === 0) {
      return;
    }
    setSaveError(null);
    try {
      await saveInitialTopics(userId, Array.from(selectedTopics));
      router.push("/");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to save topics";
      setSaveError(message);
    }
  }, [userId, selectedTopics, router]);

  const hasSelection = selectedTopics.size > 0;
  const count = selectedTopics.size;

  return (
    <section data-testid="screen-onboarding" className="onb-screen">
      <div className="onb-shell">
        <header className="onb-header">
          <span className="onb-step">Step 1 of 2 · Pick your topics</span>
          <h1 className="onb-title">
            What should land on your morning deck?
          </h1>
          <p className="onb-body">
            Choose at least one. You can change this anytime in Settings. The
            feed only shows stories that match your picks — we don&apos;t
            recommend based on behavior.
          </p>
        </header>

        <OnboardingTopicGrid
          selectedTopics={selectedTopics}
          onToggle={handleToggle}
        />

        {saveError !== null && (
          <p
            data-testid="onboarding-error"
            role="alert"
            className="onb-error"
          >
            {saveError}
          </p>
        )}

        <footer className="onb-foot">
          <span data-testid="onboarding-hint" className="onb-hint">
            {count === 0
              ? "Pick at least one"
              : `${count} selected · pick at least one`}
          </span>
          <button
            data-testid="onboarding-continue"
            className="onb-continue"
            disabled={!hasSelection}
            onClick={handleContinue}
          >
            Continue →
          </button>
        </footer>
      </div>
    </section>
  );
}
