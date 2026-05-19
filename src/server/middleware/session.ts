/**
 * Session middleware shim — auth-session
 * Reads the session cookie from a Next.js-compatible request object
 * and delegates to auth-session.readSession.
 */

import { readSession } from "@server/auth/session/index";
import type { Session } from "@server/auth/session/index";

const SESSION_COOKIE_NAME = "session";

interface RequestLike {
  cookies: {
    get?: (name: string) => { value: string } | undefined;
    [key: string]: unknown;
  };
}

/**
 * Extract and validate the session from an incoming request.
 * Returns null if no valid session is found.
 * Propagates SessionExpiredError if the session row exists but is expired.
 */
export async function readSessionFromRequest(
  req: RequestLike
): Promise<Session | null> {
  const cookieEntry = req.cookies.get?.(SESSION_COOKIE_NAME);
  const cookieValue =
    typeof cookieEntry === "object" && cookieEntry !== null
      ? cookieEntry.value
      : "";

  return readSession(cookieValue);
}
