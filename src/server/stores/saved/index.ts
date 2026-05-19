/**
 * saved-store — public API for the saved_articles table.
 * State owner: saved (modules.contract.yaml).
 */

import { Pool } from "pg";
import { AlreadySavedError } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SavedArticle {
  articleId: string;
  savedAt: string; // ISO timestamp
}

export interface SavedPage {
  items: SavedArticle[];
  nextCursor: string | null;
}

export interface PageCursor {
  cursor?: string | null;
  limit: number;
}

// ---------------------------------------------------------------------------
// DB pool singleton
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

function getDb(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("[saved-store] DATABASE_URL environment variable is not set.");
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
// Cursor helpers
// ---------------------------------------------------------------------------

interface CursorPayload {
  savedAt: string;
  articleId: string;
}

function encodeCursor(savedAt: string, articleId: string): string {
  const payload: CursorPayload = { savedAt, articleId };
  return globalThis.btoa(JSON.stringify(payload));
}

function decodeCursor(cursor: string): CursorPayload {
  const raw = globalThis.atob(cursor);
  return JSON.parse(raw) as CursorPayload;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Save an article for a user.
 * Throws AlreadySavedError if the (userId, articleId) pair already exists.
 */
export async function save(userId: string, articleId: string): Promise<void> {
  const db = getDb();
  try {
    await db.query(
      `INSERT INTO saved_articles (user_id, article_id)
       VALUES ($1, $2)`,
      [userId, articleId]
    );
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as Error & { code: string }).code === "23505"
    ) {
      throw new AlreadySavedError();
    }
    throw err;
  }
}

/**
 * Remove a saved article for a user.
 * Idempotent — does not throw if the row does not exist.
 */
export async function unsave(userId: string, articleId: string): Promise<void> {
  const db = getDb();
  await db.query(
    `DELETE FROM saved_articles WHERE user_id = $1 AND article_id = $2`,
    [userId, articleId]
  );
}

/**
 * Return a cursor-paginated page of saved articles for a user,
 * ordered by saved_at DESC, then article_id DESC for stable tie-breaking.
 */
export async function listByUser(
  userId: string,
  page: PageCursor
): Promise<SavedPage> {
  const db = getDb();
  const limit = page.limit;

  let rows: Array<{ article_id: string; saved_at: Date }>;

  if (page.cursor) {
    const { savedAt, articleId } = decodeCursor(page.cursor);
    const result = await db.query<{ article_id: string; saved_at: Date }>(
      `SELECT article_id, saved_at
       FROM saved_articles
       WHERE user_id = $1
         AND (saved_at, article_id) < ($2::timestamptz, $3)
       ORDER BY saved_at DESC, article_id DESC
       LIMIT $4`,
      [userId, savedAt, articleId, limit + 1]
    );
    rows = result.rows;
  } else {
    const result = await db.query<{ article_id: string; saved_at: Date }>(
      `SELECT article_id, saved_at
       FROM saved_articles
       WHERE user_id = $1
       ORDER BY saved_at DESC, article_id DESC
       LIMIT $2`,
      [userId, limit + 1]
    );
    rows = result.rows;
  }

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const items: SavedArticle[] = pageRows.map((r) => ({
    articleId: r.article_id,
    savedAt: r.saved_at instanceof Date ? r.saved_at.toISOString() : String(r.saved_at),
  }));

  let nextCursor: string | null = null;
  if (hasMore) {
    const last = pageRows[pageRows.length - 1];
    if (last) {
      const savedAtStr = last.saved_at instanceof Date
        ? last.saved_at.toISOString()
        : String(last.saved_at);
      nextCursor = encodeCursor(savedAtStr, last.article_id);
    }
  }

  return { items, nextCursor };
}

/**
 * Return all article IDs saved by a user (no pagination).
 */
export async function getSavedIds(userId: string): Promise<string[]> {
  const db = getDb();
  const result = await db.query<{ article_id: string }>(
    `SELECT article_id FROM saved_articles WHERE user_id = $1`,
    [userId]
  );
  return result.rows.map((r) => r.article_id);
}

/**
 * Return the total number of articles saved by a user.
 */
export async function count(userId: string): Promise<number> {
  const db = getDb();
  const result = await db.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM saved_articles WHERE user_id = $1`,
    [userId]
  );
  const row = result.rows[0];
  return row ? parseInt(row.n, 10) : 0;
}
