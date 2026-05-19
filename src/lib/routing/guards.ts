/**
 * Routing guards — routing module
 *
 * Implements auth + onboarding route guard logic.
 * Pure functions: no I/O, no side effects.
 */

import type { Session } from "@server/auth/session/types";
import type { UserPrefs } from "@server/prefs/index";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GuardInput {
  route: string;
  session: Session | null;
  prefs: UserPrefs | null;
}

export type GuardResult =
  | { type: "allow"; params?: Record<string, string> }
  | { type: "redirect"; destination: string };

// ---------------------------------------------------------------------------
// Route constants
// ---------------------------------------------------------------------------

/** Routes that require a valid session. */
const PROTECTED_ROUTE_PREFIXES: readonly string[] = [
  "/feed",
  "/saved",
  "/settings",
  "/article/",
  "/onboarding",
];

/** Routes that are explicitly public (no session required). */
const PUBLIC_ROUTES: readonly string[] = ["/login", "/auth/verify"];

// ---------------------------------------------------------------------------
// Predicates
// ---------------------------------------------------------------------------

/**
 * Returns true if the route requires an authenticated session.
 * /login and /auth/verify are public; everything else listed in
 * PROTECTED_ROUTE_PREFIXES requires auth.
 */
export function isProtectedRoute(route: string): boolean {
  for (const pub of PUBLIC_ROUTES) {
    if (route === pub || route.startsWith(pub + "/")) {
      return false;
    }
  }
  for (const prefix of PROTECTED_ROUTE_PREFIXES) {
    if (route === prefix || route.startsWith(prefix + "/") || route.startsWith(prefix)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Article route helpers
// ---------------------------------------------------------------------------

/**
 * Build the canonical /article/:id URL.
 * AC-32: id must not be mutated.
 */
export function buildArticleDetailRoute(id: string): string {
  return `/article/${id}`;
}

/** Extract the article id from a /article/:id route, or null if not matched. */
function extractArticleId(route: string): string | null {
  const prefix = "/article/";
  if (route.startsWith(prefix) && route.length > prefix.length) {
    return route.slice(prefix.length);
  }
  return null;
}

// ---------------------------------------------------------------------------
// Guard resolution
// ---------------------------------------------------------------------------

/**
 * Resolve the route guard decision for a given input.
 *
 * Priority:
 *   1. Unauthenticated + protected route -> redirect /login
 *   2. Authenticated + onboarding incomplete + not on /onboarding -> redirect /onboarding
 *   3. Otherwise -> allow (with optional params for article routes)
 */
export function resolveRouteGuard(input: GuardInput): GuardResult {
  const { route, session, prefs } = input;

  // 1. Authentication check
  if (session === null && isProtectedRoute(route)) {
    return { type: "redirect", destination: "/login" };
  }

  // 2. Onboarding check (only for authenticated users on protected routes)
  if (
    session !== null &&
    prefs !== null &&
    prefs.onboardingComplete === false &&
    route !== "/onboarding"
  ) {
    return { type: "redirect", destination: "/onboarding" };
  }

  // 3. Allow - extract params for article routes
  const articleId = extractArticleId(route);
  if (articleId !== null) {
    return { type: "allow", params: { id: articleId } };
  }

  return { type: "allow" };
}
