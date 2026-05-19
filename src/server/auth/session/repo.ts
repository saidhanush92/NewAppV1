/**
 * Database queries for the sessions table — auth-session module.
 */

import { getDb } from "./db";
import type { Session } from "./types";

interface SessionRow {
  id: string;
  user_id: string;
  email: string;
  expires_at: Date;
}

const THIRTY_DAYS_SECONDS = 2592000;

/**
 * Insert a new session row and return it.
 * expiresAt = NOW() + 30 days.
 */
export async function insertSession(
  userId: string,
  token: string
): Promise<Session> {
  const db = getDb();
  const result = await db.query<SessionRow>(
    `INSERT INTO sessions (id, user_id, token, expires_at)
     VALUES (gen_random_uuid(), $1, $2, NOW() + interval '${THIRTY_DAYS_SECONDS} seconds')
     RETURNING
       sessions.id,
       sessions.user_id,
       sessions.expires_at,
       (SELECT email FROM users WHERE users.id = sessions.user_id) AS email`,
    [userId, token]
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error("[auth-session] Failed to insert session row.");
  }

  return {
    sessionId: row.id,
    user: { id: row.user_id, email: row.email },
    expiresAt: row.expires_at,
  };
}

/**
 * Look up a session by its token value.
 * Returns null if no matching row is found.
 * Returns the row (including expires_at) so the caller can check expiry.
 */
export async function findSessionByToken(
  token: string
): Promise<Session | null> {
  const db = getDb();
  const result = await db.query<SessionRow>(
    `SELECT
       s.id,
       s.user_id,
       s.expires_at,
       u.email
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = $1`,
    [token]
  );

  const row = result.rows[0];
  if (!row) return null;

  return {
    sessionId: row.id,
    user: { id: row.user_id, email: row.email },
    expiresAt: row.expires_at,
  };
}

/**
 * Delete a session row by sessionId.
 * Returns the number of rows deleted (0 = not found).
 */
export async function deleteSessionById(sessionId: string): Promise<number> {
  const db = getDb();
  const result = await db.query(
    "DELETE FROM sessions WHERE id = $1",
    [sessionId]
  );
  return result.rowCount ?? 0;
}

/**
 * Delete all sessions whose expires_at is in the past.
 * Returns the number of rows deleted.
 */
export async function deleteExpiredSessions(): Promise<number> {
  const db = getDb();
  const result = await db.query<{ id: string }>(
    "DELETE FROM sessions WHERE expires_at < NOW() RETURNING id"
  );
  return result.rowCount ?? 0;
}
