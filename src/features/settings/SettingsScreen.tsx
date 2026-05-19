"use client";

import React from "react";
import type { TopicRageRate } from "@shared-types";
import { SettingsTopicGrid } from "./SettingsTopicGrid";
import { logout } from "./actions/logout";
import "./settings.css";

interface SettingsScreenProps {
  email: string;
  savedCount: number;
  selectedTopics: string[];
  rageDismissRates: TopicRageRate[];
}

export function SettingsScreen({
  email,
  savedCount,
  selectedTopics,
  rageDismissRates: _rageDismissRates,
}: SettingsScreenProps) {
  async function handleLogout() {
    await logout();
  }

  return (
    <main data-testid="screen-settings" className="set-screen">
      <header className="set-header">
        <h1 className="set-title">Settings</h1>
      </header>

      <section className="set-section">
        <span className="set-label">Account</span>
        <div className="set-meta-row">
          <div>
            <span className="set-label" style={{ fontSize: 9 }}>
              Email
            </span>
            <span data-testid="settings-email" className="set-value">
              {email}
            </span>
          </div>
          <div>
            <span className="set-label" style={{ fontSize: 9 }}>
              Saved
            </span>
            <span data-testid="settings-saved-count" className="set-value">
              {savedCount} saved articles
            </span>
          </div>
        </div>
      </section>

      <section className="set-section">
        <span className="set-label">Topics · Keep at least one selected</span>
        <SettingsTopicGrid initialTopics={selectedTopics} />
      </section>

      <section className="set-section">
        <span className="set-label">Session</span>
        <button
          data-testid="settings-logout"
          className="set-logout"
          type="button"
          onClick={handleLogout}
        >
          Log out
        </button>
      </section>
    </main>
  );
}
