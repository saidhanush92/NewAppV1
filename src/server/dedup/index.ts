/**
 * Dedup module public API.
 * Exports: dedupByUrl, dedupByTrgm, mergeSources
 *
 * Invariants (modules.contract.yaml §dedup):
 *   - URL canonicalization: strip utm_*, fbclid, gclid; lowercase host+scheme; trailing slash
 *   - Trigram threshold: 0.7; window: caller-supplied windowHours
 *   - Earliest published wins canonical; later sources append to additional_sources
 *   - dedup_url_hits / dedup_trgm_hits: one row per duplicate detected (per call)
 */

import type { NormalizedArticle } from "@shared-types/index";
import { DedupCanonicalConflict } from "@shared-types/errors";
import { getDb } from "./db";
import { canonicalizeUrl } from "./canonicalize";
import { findTrgmMatch, recordTrgmHit } from "./trigram";

export interface DedupResult {
  isDuplicate: boolean;
  canonicalId: string | null;
}

/**
 * Checks whether an article with the same canonical URL already exists.
 * Canonicalizes the incoming URL before querying.
 * If a duplicate is found, inserts one row into dedup_url_hits.
 * Returns the earliest-published match as canonical when multiple exist.
 */
export async function dedupByUrl(
  article: NormalizedArticle
): Promise<DedupResult> {
  const db = getDb();
  const normalized = canonicalizeUrl(article.url);

  const result = await db.query<{ id: string }>(
    `SELECT id
     FROM articles
     WHERE canonical_url = $1
     ORDER BY published_at ASC
     LIMIT 1`,
    [normalized]
  );

  const row = result.rows[0];
  if (!row) {
    return { isDuplicate: false, canonicalId: null };
  }

  await db.query(
    `INSERT INTO dedup_url_hits (canonical_id, detected_at)
     VALUES ($1::uuid, NOW())`,
    [row.id]
  );

  return { isDuplicate: true, canonicalId: row.id };
}

/**
 * Checks whether an article with a trigram-similar title exists within
 * the given time window.
 * If a duplicate is found, inserts one row into dedup_trgm_hits.
 * windowHours = 0 → always returns isDuplicate=false.
 */
export async function dedupByTrgm(
  article: NormalizedArticle,
  windowHours: number
): Promise<DedupResult> {
  const db = getDb();
  const match = await findTrgmMatch(db, article, windowHours);

  if (!match) {
    return { isDuplicate: false, canonicalId: null };
  }

  await recordTrgmHit(db, match.id);

  return { isDuplicate: true, canonicalId: match.id };
}

/**
 * Appends newSource to the canonical article's additional_sources array.
 * Idempotent: does not add duplicates.
 * Throws DedupCanonicalConflict if the canonicalId does not exist.
 * Does not modify the source column.
 */
export async function mergeSources(
  canonicalId: string,
  newSource: string
): Promise<void> {
  const db = getDb();

  const result = await db.query<{ id: string }>(
    `UPDATE articles
     SET additional_sources = array_append(
       array_remove(additional_sources, $2::text),
       $2::text
     )
     WHERE id = $1
     RETURNING id`,
    [canonicalId, newSource]
  );

  if (result.rowCount === 0) {
    throw new DedupCanonicalConflict(
      `Canonical article not found: ${canonicalId}`
    );
  }
}
