"use client";

import React, { useState } from "react";
import { TOPICS, type Topic } from "@shared-types";
import { updateTopics } from "./actions/updateTopics";

interface SettingsTopicGridProps {
  initialTopics: string[];
  onSaved?: (topics: string[]) => void;
}

export function SettingsTopicGrid({
  initialTopics,
  onSaved,
}: SettingsTopicGridProps) {
  const [selected, setSelected] = useState<string[]>(initialTopics);
  const [showToast, setShowToast] = useState(false);
  const [minTopicHint, setMinTopicHint] = useState(false);

  function handleToggle(topic: Topic) {
    const isSelected = selected.includes(topic);
    if (isSelected && selected.length === 1) {
      setMinTopicHint(true);
      return;
    }
    setMinTopicHint(false);
    if (isSelected) {
      setSelected(selected.filter((t) => t !== topic));
    } else {
      setSelected([...selected, topic]);
    }
  }

  async function handleSave() {
    const hasChanged =
      selected.length !== initialTopics.length ||
      selected.some((t) => !initialTopics.includes(t));

    if (!hasChanged) {
      return;
    }

    await updateTopics(selected);
    setShowToast(true);
    onSaved?.(selected);
  }

  return (
    <div>
      <div data-testid="settings-topics" className="set-topic-grid">
        {TOPICS.map((topic) => {
          const isOn = selected.includes(topic);
          return (
            <button
              key={topic}
              data-testid={`settings-topic-${topic}`}
              className="set-chip"
              aria-pressed={isOn ? "true" : "false"}
              onClick={() => handleToggle(topic)}
              type="button"
            >
              <span style={{ textTransform: "capitalize" }}>{topic}</span>
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 11,
                  opacity: 0.55,
                }}
              >
                {isOn ? "✓" : "·"}
              </span>
            </button>
          );
        })}
      </div>

      {minTopicHint && (
        <p role="alert" className="set-min-hint">
          Keep at least one topic selected.
        </p>
      )}

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          marginTop: 14,
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-body)",
            fontSize: 12,
            color: "var(--muted)",
          }}
        >
          {selected.length} selected · changes apply on next feed visit
        </span>
        <button
          data-testid="settings-save"
          className="set-save-btn"
          type="button"
          onClick={handleSave}
        >
          Save changes
        </button>
      </div>

      {showToast && (
        <div
          data-testid="settings-toast-success"
          className="set-toast"
          role="status"
        >
          Topics saved · feed will refresh on next visit.
        </div>
      )}
    </div>
  );
}
