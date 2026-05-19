/**
 * auth-session public API
 *
 * Exports: createSession, invalidateSession, readSession
 * Types:   Session, SessionCookie
 *
 * Contract:
 *   - readSession returns null when no row is found (including post-invalidate).
 *   - readSession throws SessionExpiredError when a row exists with expiresAt <= now().
 *   - invalidateSession is idempotent — calling it twice does not throw.
 *   - createSession returns SessionCookie with httpOnly, secure, sameSite:'lax', maxAge:2592000.
 */

import { randomUUID } from "crypto";
import { SessionExpiredError } from "@shared-types/errors";
import {
  insertSession,
  findSessionByToken,
  deleteSessionById,
  deleteExpiredSessions,
} from "./repo";
import type { Session, SessionCookie } from "./types";

export type { Session, SessionCookie } from "./types";

const MAX_AGE_SECONDS = 2592000; // 30 days

/**
 * Create a new session for the given userId.
 * Persists the session to the database and returns a browser-ready cookie descriptor.
 */
export async function createSession(userId: string): Promise<SessionCookie> {
  const token = randomUUID();
  await insertSession(userId, token);

  return {
    value: token,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: MAX_AGE_SECONDS,
  };
}

/**
 * Read and validate a session from a cookie value.
 *
 * Returns null  — no row found (missing, deleted, never existed).
 * Throws SessionExpiredError — row exists but expiresAt <= now().
 */
export async function readSession(cookieValue: string): Promise<Session | null> {
  if (!cookieValue) return null;

  let session: Session | null;
  try {
    session = await findSessionByToken(cookieValue);
  } catch {
    return null;
  }

  if (session === null) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    throw new SessionExpiredError();
  }

  return session;
}

/**
 * Invalidate (delete) a session by its sessionId.
 * Idempotent: calling with an already-deleted or unknown sessionId does not throw.
 */
export async function invalidateSession(_sessionId: string): Promise<void> {
  await deleteSessionById(_sessionId);
  // rowCount 0 means already deleted — silently succeed (idempotent).
}

/**
 * Delete every session whose expires_at is in the past.
 * Intended to be invoked by the scheduled cleanup cron.
 * Idempotent: a no-op when there are no expired rows.
 */
export async function cleanupExpiredSessions(): Promise<{ deletedCount: number }> {
  const deletedCount = await deleteExpiredSessions();
  return { deletedCount };
}
