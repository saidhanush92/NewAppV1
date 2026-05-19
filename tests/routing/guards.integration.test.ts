/**
 * Integration tests — routing/guards
 * Phase: G7A (slice-first, integration-first)
 *
 * Tests exercise the public guard API declared in src/lib/routing/guards.ts
 * using real Session / UserPrefs value shapes from auth-session and user-prefs.
 * No mocking of the module under test. External I/O (DB) is mocked only at the
 * repo boundary so tests remain deterministic without a live database.
 *
 * AC coverage:
 *   AC-7  — onboarding-incomplete redirect
 *   AC-26 — protected routes redirect to /login when unauthenticated
 *   AC-32 — article detail navigation preserves articleId param
 *   AC-34 — settings reachable when authenticated + onboarded
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Module under test — guards.ts (empty stub during RED phase)
// ---------------------------------------------------------------------------
import {
  resolveRouteGuard,
  isProtectedRoute,
  buildArticleDetailRoute,
  type GuardInput,
  type GuardResult,
} from "@/lib/routing/guards";

// ---------------------------------------------------------------------------
// Fixtures — real-shaped Session and UserPrefs objects
// ---------------------------------------------------------------------------

import type { Session } from "@server/auth/session/types";
import type { UserPrefs } from "@server/prefs/index";

function makeSession(overrides: Partial<Session> = {}): Session {
  return {
    sessionId: "sess-abc-123",
    user: { id: "user-1", email: "beta@example.com" },
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24), // +1 day
    ...overrides,
  };
}

function makePrefs(overrides: Partial<UserPrefs> = {}): UserPrefs {
  return {
    topics: ["tech", "science"],
    onboardingComplete: true,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// AC-26 — Protected routes redirect to /login when unauthenticated
// ---------------------------------------------------------------------------

describe("AC-26 — protected routes redirect to /login when unauthenticated", () => {
  it("returns redirect to /login when session is null for /feed", () => {
    const input: GuardInput = {
      route: "/feed",
      session: null,
      prefs: null,
    };

    const result: GuardResult = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });

  it("returns redirect to /login when session is null for /saved", () => {
    const input: GuardInput = { route: "/saved", session: null, prefs: null };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });

  it("returns redirect to /login when session is null for /settings", () => {
    const input: GuardInput = { route: "/settings", session: null, prefs: null };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });

  it("returns redirect to /login when session is null for /article/:id", () => {
    const input: GuardInput = {
      route: "/article/abc-123",
      session: null,
      prefs: null,
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });

  it("does NOT redirect /login itself when unauthenticated", () => {
    const input: GuardInput = { route: "/login", session: null, prefs: null };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("allow");
  });

  it("does NOT redirect /auth/verify when unauthenticated", () => {
    const input: GuardInput = {
      route: "/auth/verify",
      session: null,
      prefs: null,
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("allow");
  });
});

// ---------------------------------------------------------------------------
// AC-7 — First-time user is routed to /onboarding after magic-link login
// ---------------------------------------------------------------------------

describe("AC-7 — onboarding-incomplete user is redirected to /onboarding", () => {
  it("redirects authenticated user with onboardingComplete=false from /feed to /onboarding", () => {
    const input: GuardInput = {
      route: "/feed",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: false, topics: null }),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/onboarding");
  });

  it("redirects authenticated user with onboardingComplete=false from /saved to /onboarding", () => {
    const input: GuardInput = {
      route: "/saved",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: false, topics: null }),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/onboarding");
  });

  it("allows an authenticated user with onboardingComplete=false to access /onboarding itself", () => {
    const input: GuardInput = {
      route: "/onboarding",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: false, topics: null }),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("allow");
  });

  it("does NOT redirect to /onboarding if onboardingComplete=true", () => {
    const input: GuardInput = {
      route: "/feed",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: true }),
    };

    const result = resolveRouteGuard(input);

    // Should be allowed through (onboarded + authenticated)
    expect(result.type).toBe("allow");
  });

  it("unauthenticated user is redirected to /login (not /onboarding) even if prefs missing", () => {
    const input: GuardInput = {
      route: "/feed",
      session: null,
      prefs: null,
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });
});

// ---------------------------------------------------------------------------
// AC-32 — Article detail navigation preserves articleId
// ---------------------------------------------------------------------------

describe("AC-32 — article detail route preserves articleId", () => {
  it("buildArticleDetailRoute constructs /article/:id with the given id", () => {
    const route = buildArticleDetailRoute("art-xyz-789");

    expect(route).toBe("/article/art-xyz-789");
  });

  it("buildArticleDetailRoute round-trips any alphanumeric-dash id without mutation", () => {
    const id = "breaking-news-2026-05-17";
    const route = buildArticleDetailRoute(id);

    expect(route).toContain(id);
    expect(route.startsWith("/article/")).toBe(true);
  });

  it("guard allows /article/:id for authenticated + onboarded user and exposes correct params", () => {
    const input: GuardInput = {
      route: "/article/art-xyz-789",
      session: makeSession(),
      prefs: makePrefs(),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("allow");
    expect((result as { type: "allow"; params?: Record<string, string> }).params?.id).toBe(
      "art-xyz-789"
    );
  });

  it("guard redirects /article/:id to /login when unauthenticated, preserving no article id leak", () => {
    const input: GuardInput = {
      route: "/article/art-xyz-789",
      session: null,
      prefs: null,
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    // Destination must be /login — not exposing the article id in the redirect
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });
});

// ---------------------------------------------------------------------------
// AC-34 — Settings is reachable when authenticated + onboarded
// ---------------------------------------------------------------------------

describe("AC-34 — /settings reachable for authenticated and onboarded user", () => {
  it("allows /settings for fully authenticated + onboarded user", () => {
    const input: GuardInput = {
      route: "/settings",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: true }),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("allow");
  });

  it("redirects /settings to /login when session is null", () => {
    const input: GuardInput = {
      route: "/settings",
      session: null,
      prefs: null,
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/login");
  });

  it("redirects /settings to /onboarding when authenticated but onboarding incomplete", () => {
    const input: GuardInput = {
      route: "/settings",
      session: makeSession(),
      prefs: makePrefs({ onboardingComplete: false }),
    };

    const result = resolveRouteGuard(input);

    expect(result.type).toBe("redirect");
    expect((result as { type: "redirect"; destination: string }).destination).toBe("/onboarding");
  });
});

// ---------------------------------------------------------------------------
// isProtectedRoute predicate (surface contract)
// ---------------------------------------------------------------------------

describe("isProtectedRoute — route classification predicate", () => {
  it("marks /feed as protected", () => {
    expect(isProtectedRoute("/feed")).toBe(true);
  });

  it("marks /saved as protected", () => {
    expect(isProtectedRoute("/saved")).toBe(true);
  });

  it("marks /settings as protected", () => {
    expect(isProtectedRoute("/settings")).toBe(true);
  });

  it("marks /article/:id as protected", () => {
    expect(isProtectedRoute("/article/some-id")).toBe(true);
  });

  it("marks /onboarding as protected (requires session, even if not fully onboarded)", () => {
    expect(isProtectedRoute("/onboarding")).toBe(true);
  });

  it("marks /login as NOT protected", () => {
    expect(isProtectedRoute("/login")).toBe(false);
  });

  it("marks /auth/verify as NOT protected", () => {
    expect(isProtectedRoute("/auth/verify")).toBe(false);
  });
});
