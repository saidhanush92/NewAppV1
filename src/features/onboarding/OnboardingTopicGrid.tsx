"use client";

import React from "react";

interface Topic {
  id: string;
  label: string;
  meta: string;
  testId: string;
}

const TOPICS: Topic[] = [
  { id: "tech", label: "Technology", meta: "AI · Software · Devices", testId: "topic-tech" },
  { id: "business", label: "Business", meta: "Markets · Companies · Macro", testId: "topic-business" },
  { id: "world", label: "World", meta: "Politics · Conflict · Trade", testId: "topic-world" },
  { id: "science", label: "Science", meta: "Research · Space · Climate", testId: "topic-science" },
  { id: "sports", label: "Sports", meta: "Leagues · Trades · Outcomes", testId: "topic-sports" },
];

interface OnboardingTopicGridProps {
  selectedTopics: ReadonlySet<string>;
  onToggle: (topicId: string) => void;
}

export function OnboardingTopicGrid({
  selectedTopics,
  onToggle,
}: OnboardingTopicGridProps): React.ReactElement {
  return (
    <fieldset
      data-testid="onboarding-topics"
      className="onb-topic-grid"
    >
      <legend style={{ position: "absolute", left: -9999 }}>Topics</legend>
      {TOPICS.map((topic) => {
        const isSelected = selectedTopics.has(topic.id);
        return (
          <button
            key={topic.id}
            type="button"
            className="onb-chip"
            data-testid={topic.testId}
            aria-pressed={isSelected}
            onClick={() => onToggle(topic.id)}
          >
            <span className="onb-chip-label">{topic.label}</span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 10,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                opacity: 0.7,
              }}
            >
              {topic.meta}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
