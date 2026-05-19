"use client";

import React from "react";

export function MobileTabbar() {
  return (
    <nav
      aria-label="Mobile navigation"
      data-handle="mobile-tabbar"
      className="tabbar"
    >
      <a href="/feed" data-handle="tab-feed" className="tab">
        <span className="tab-dot" />
        Feed
      </a>
      <a href="/saved" data-handle="tab-saved" className="tab">
        <span className="tab-dot" />
        Saved
      </a>
      <a href="/settings" data-handle="tab-settings" className="tab">
        <span className="tab-dot" />
        Settings
      </a>
    </nav>
  );
}
