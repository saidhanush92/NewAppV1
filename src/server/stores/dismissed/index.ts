/**
 * dismissed-store — public API for article dismissal.
 *
 * State owner: dismissed_articles table (modules.contract.yaml).
 * All functions use the shared pg Pool from auth-session/db.ts pattern.
 */

import { Pool } from "pg";
import {
  AlreadyDismissedError,
  GraceExpiredError,
  NeverDismissedError,
} from "@shared-types/errors";

// ---------------------------------------------------------------------------
// Internal pool singleton (mirrors auth-session/db.ts pattern)
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

function getDb(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "[dismissed-store] DATABASE_URL environment variable is not set."
    );
  }

  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  return pool;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Records a dismissal for the given user + article pair.
 *
 * Throws AlreadyDismissedError if the pair already exists.
 * Throws a foreign-key error (from pg) if userId does not exist in users.
 */
export async function dismiss(
  userId: string,
  articleId: string
): Promise<void> {
  const db = getDb();

  const result = await db.query(
    `INSERT INTO dismissed_articles (user_id, article_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, article_id) DO NOTHING`,
    [userId, articleId]
  );

  if (result.rowCount === 0) {
    throw new AlreadyDismissedError();
  }
}

/**
 * Removes the dismissal record if it was created within gracePeriodSec seconds.
 *
 * Grace semantics: strict less-than. elapsed < gracePeriodSec → allow.
 *                  elapsed >= gracePeriodSec → throw GraceExpiredError.
 *
 * Throws NeverDismissedError if no dismissal row exists.
 * Throws GraceExpiredError if the grace window has closed.
 */
const DEFAULT_UNDO_GRACE_SEC = 5;

export async function undoDismissWithinGrace(
  userId: string,
  articleId: string,
  gracePeriodSec: number = DEFAULT_UNDO_GRACE_SEC
): Promise<void> {
  const db = getDb();

  // Attempt an atomic delete that only succeeds within the grace window.
  const deleteResult = await db.query(
    `DELETE FROM dismissed_articles
     WHERE user_id = $1
       AND article_id = $2
       AND EXTRACT(EPOCH FROM (NOW() - dismissed_at)) < $3`,
    [userId, articleId, gracePeriodSec]
  );

  if (deleteResult.rowCount !== null && deleteResult.rowCount > 0) {
    // Row deleted — undo succeeded within grace.
    return;
  }

  // Zero rows deleted: determine why.
  const checkResult = await db.query<{ exists: boolean }>(
    `SELECT EXISTS(
       SELECT 1 FROM dismissed_articles
       WHERE user_id = $1 AND article_id = $2
     ) AS exists`,
    [userId, articleId]
  );

  const row = checkResult.rows[0];
  const rowExists = row?.exists ?? false;

  if (!rowExists) {
    throw new NeverDismissedError();
  }

  throw new GraceExpiredError();
}

/**
 * Returns all articleIds dismissed by the given user.
 * Returns an empty array for non-existent userId (no throw).
 */
export async function getDismissedIds(userId: string): Promise<string[]> {
  const db = getDb();

  const result = await db.query<{ article_id: string }>(
    `SELECT article_id FROM dismissed_articles WHERE user_id = $1`,
    [userId]
  );

  return result.rows.map((r) => r.article_id);
}
