"use client";

import React from "react";

export interface LeftRailProps {
  userEmail: string;
  savedCount: number;
  statSeen: number;
  statSaved: number;
  statDismissed: number;
}

export function LeftRail({
  userEmail,
  savedCount,
  statSeen,
  statSaved,
  statDismissed,
}: LeftRailProps) {
  return (
    <aside
      data-handle="left-rail"
      className="rail"
      aria-label="Primary navigation"
    >
      <div className="brand">
        Broadsheet <small>AI</small>
      </div>
      <nav
        className="nav"
        aria-label="Main navigation"
        data-handle="rail-nav"
      >
        <a href="/feed" data-handle="nav-feed" className="nav-item">
          <span className="nav-label">
            <span className="nav-dot" />
            Feed
          </span>
          <span data-handle="nav-feed-count" className="nav-count">
            {savedCount}
          </span>
        </a>
        <a href="/saved" data-handle="nav-saved" className="nav-item">
          <span className="nav-label">
            <span className="nav-dot" />
            Saved
          </span>
          <span data-handle="saved-count" className="nav-count">
            {savedCount}
          </span>
        </a>
        <a href="/settings" data-handle="nav-settings" className="nav-item">
          <span className="nav-label">
            <span className="nav-dot" />
            Settings
          </span>
          <span className="nav-count">·</span>
        </a>
      </nav>

      <div className="rail-spacer" />

      <div data-handle="rail-session" className="session">
        <span className="session-label">Session</span>
        <span data-handle="user-email" className="session-email">
          {userEmail}
        </span>
        <div className="session-stats">
          <span>
            <b data-handle="stat-seen">{statSeen}</b> seen
          </span>
          <span>
            <b data-handle="stat-saved">{statSaved}</b> saved
          </span>
          <span>
            <b data-handle="stat-dismissed">{statDismissed}</b> dismissed
          </span>
        </div>
      </div>
    </aside>
  );
}
