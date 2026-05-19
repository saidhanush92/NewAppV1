/**
 * Trigram-based deduplication using pg_trgm.
 * Threshold: >= 0.7 similarity
 * Window: caller-supplied windowHours (0 means no window, always returns false)
 */

import type { Pool } from "pg";
import type { NormalizedArticle } from "@shared-types/index";

export interface TrgmMatch {
  id: string;
  publishedAt: Date;
}

/**
 * Queries the articles table for an existing article whose title is
 * trigram-similar (>= 0.7) to the incoming article's title, within the
 * specified time window. Returns the earliest-published match, or null.
 *
 * windowHours = 0 always returns null (no time window; no matches possible).
 */
export async function findTrgmMatch(
  db: Pool,
  article: NormalizedArticle,
  windowHours: number
): Promise<TrgmMatch | null> {
  if (windowHours === 0) {
    return null;
  }

  const result = await db.query<{ id: string; published_at: Date }>(
    `SELECT id, published_at
     FROM articles
     WHERE similarity(title, $1) >= 0.7
       AND published_at >= ($2::timestamptz - ($3 * interval '1 hour'))
       AND published_at <= $2::timestamptz
     ORDER BY published_at ASC
     LIMIT 1`,
    [article.title, article.publishedAt, windowHours]
  );

  const row = result.rows[0];
  if (!row) return null;

  return { id: row.id, publishedAt: row.published_at };
}

/**
 * Inserts a row into dedup_trgm_hits for the given canonical article ID.
 * Each call inserts one row (counter increments per call, not upsert).
 */
export async function recordTrgmHit(
  db: Pool,
  canonicalId: string
): Promise<void> {
  await db.query(
    `INSERT INTO dedup_trgm_hits (canonical_id, detected_at)
     VALUES ($1::uuid, NOW())`,
    [canonicalId]
  );
}
