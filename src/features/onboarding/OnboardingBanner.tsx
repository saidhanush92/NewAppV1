"use client";

import React from "react";

interface OnboardingBannerProps {
  onboardingComplete: boolean;
}

export function OnboardingBanner({
  onboardingComplete,
}: OnboardingBannerProps): React.ReactElement | null {
  if (onboardingComplete) {
    return null;
  }

  return (
    <div
      data-testid="onboarding-banner"
      role="banner"
      className="onb-banner"
      style={{ marginBottom: 18 }}
    >
      Complete your profile — pick topics to personalise your feed.{" "}
      <a
        href="/onboarding"
        style={{
          color: "var(--signal-ink)",
          fontWeight: 600,
          textDecoration: "underline",
        }}
      >
        Get started
      </a>
    </div>
  );
}
