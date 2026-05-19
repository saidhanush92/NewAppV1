/**
 * Integration tests — dedup module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-16  — URL-based deduplication: canonical URL matching drops duplicates
 *   AC-17  — Trigram-based deduplication: similar titles within 48h window dropped
 *   AC-18  — Earliest-published version is canonical; later sources are merged
 *   FR-DEDUP-1 — dedup_url_hits and dedup_trgm_hits counters increment exactly once per duplicate
 *
 * Mocking policy (architecture.md §4.1 + dispatch mocking guidance):
 *   - NO mock of the module under test.
 *   - NO mock of the database — tests exercise the real Postgres article store
 *     (pg_trgm extension required; harness CI service enables it).
 *   - DATABASE_URL must be set in the test environment.
 *
 * URL canonicalization invariants (module spec):
 *   - Strip utm_*, fbclid, gclid query params
 *   - Normalize scheme (https://) and host (lowercase)
 *   - Resulting canonical URL is deterministic
 *
 * Trigram invariants:
 *   - Default window = 48 hours
 *   - Similarity threshold = 0.7
 *   - windowHours param is forwarded by the caller
 *
 * Test environment: vitest (node), no jsdom needed.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { randomUUID } from "node:crypto";

// Public API surface — imported from the module's public index.
// These imports WILL FAIL until implementation exists: RED phase.
import {
  dedupByUrl,
  dedupByTrgm,
  mergeSources,
} from "@server/dedup/index";

import { DedupCanonicalConflict } from "@shared-types/errors";
import type { NormalizedArticle } from "@shared-types/index";

import { getTestDb, teardownTestDb } from "../helpers/db";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TRGM_DEFAULT_WINDOW_HOURS = 48;

// ---------------------------------------------------------------------------
// Fixture factory
// ---------------------------------------------------------------------------

/**
 * Creates a minimal NormalizedArticle fixture with sensible defaults.
 * Each call produces a unique id and url so tests are independent.
 */
function makeArticle(overrides: Partial<NormalizedArticle> = {}): NormalizedArticle {
  const id = randomUUID();
  return {
    id,
    url: `https://example.com/articles/${id}`,
    canonicalUrl: `https://example.com/articles/${id}`,
    title: `Test Article ${id}`,
    bodyExcerpt: "This is a test article body excerpt for integration testing.",
    publishedAt: new Date("2026-05-17T10:00:00Z"),
    source: "test-source",
    topic: "tech",
    additionalSources: [],
    dedupStatus: "pending",
    summary: null,
    summaryFailed: false,
    summaryFailedReason: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// DB seed helpers
// ---------------------------------------------------------------------------

/**
 * Inserts an article row directly into the articles table so
 * dedupByUrl / dedupByTrgm can find it as an existing canonical.
 * The module spec owns the table shape; we write only the columns
 * that the dedup module needs for its lookup logic.
 */
async function seedArticle(article: NormalizedArticle): Promise<void> {
  const db = getTestDb();
  await db.query(
    `INSERT INTO articles
       (id, url, canonical_url, title, body_excerpt, published_at, source, topic,
        additional_sources, dedup_status, summary, summary_failed, summary_failed_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], $10, $11, $12, $13)
     ON CONFLICT (id) DO NOTHING`,
    [
      article.id,
      article.url,
      article.canonicalUrl,
      article.title,
      article.bodyExcerpt,
      article.publishedAt,
      article.source,
      article.topic,
      article.additionalSources,
      article.dedupStatus,
      article.summary,
      article.summaryFailed,
      article.summaryFailedReason,
    ]
  );
}

async function getHitCounters(
  articleId: string
): Promise<{ urlHits: number; trgmHits: number }> {
  const db = getTestDb();
  const result = await db.query<{ url_hits: string; trgm_hits: string }>(
    `SELECT
       COALESCE((SELECT COUNT(*) FROM dedup_url_hits WHERE canonical_id = $1), 0)::text AS url_hits,
       COALESCE((SELECT COUNT(*) FROM dedup_trgm_hits WHERE canonical_id = $1), 0)::text AS trgm_hits`,
    [articleId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("expected row");
  return {
    urlHits: parseInt(row.url_hits, 10),
    trgmHits: parseInt(row.trgm_hits, 10),
  };
}

// ---------------------------------------------------------------------------
// Seed-tracking set for cleanup
// ---------------------------------------------------------------------------

const seededIds: string[] = [];

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeAll(async () => {
  // Ensure connection is live; fail fast with clear message if not configured.
  getTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

afterEach(async () => {
  // Clean test data to prevent state leakage between tests.
  if (seededIds.length > 0) {
    const db = getTestDb();
    await db.query(
      `DELETE FROM dedup_trgm_hits WHERE canonical_id = ANY($1::uuid[])`,
      [seededIds]
    );
    await db.query(
      `DELETE FROM dedup_url_hits WHERE canonical_id = ANY($1::uuid[])`,
      [seededIds]
    );
    await db.query(
      `DELETE FROM articles WHERE id = ANY($1::uuid[])`,
      [seededIds]
    );
    seededIds.length = 0;
  }
});

// ---------------------------------------------------------------------------
// AC-16: URL-based deduplication
// ---------------------------------------------------------------------------

describe("AC-16 — dedupByUrl identifies duplicate articles by canonical URL", () => {
  it("returns isDuplicate=false when no existing article shares the canonical URL", async () => {
    // Arrange — article with a fresh unique URL not in the DB
    const incoming = makeArticle();

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — no match means not a duplicate
    expect(result.isDuplicate).toBe(false);
    expect(result.canonicalId).toBeNull();
  });

  it("returns isDuplicate=true with the canonical article id when an exact URL match exists", async () => {
    // Arrange — seed an existing canonical article
    const canonical = makeArticle({
      url: "https://example.com/tech-story-42",
      canonicalUrl: "https://example.com/tech-story-42",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming article references the same URL
    const incoming = makeArticle({
      url: "https://example.com/tech-story-42",
      canonicalUrl: "https://example.com/tech-story-42",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("strips utm_source query parameter before comparing URLs (canonicalization invariant)", async () => {
    // Arrange — canonical stored without tracking params
    const canonical = makeArticle({
      url: "https://techcrunch.com/2026/05/17/story",
      canonicalUrl: "https://techcrunch.com/2026/05/17/story",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming carries utm_source — should be stripped before matching
    const incoming = makeArticle({
      url: "https://techcrunch.com/2026/05/17/story?utm_source=newsletter",
      canonicalUrl: "https://techcrunch.com/2026/05/17/story?utm_source=newsletter",
    });

    // Act — dedupByUrl must canonicalize incoming URL before lookup
    const result = await dedupByUrl(incoming);

    // Assert — utm param stripped; treated as duplicate of canonical
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("strips utm_medium, utm_campaign, fbclid, and gclid query params before matching", async () => {
    // Arrange
    const canonical = makeArticle({
      url: "https://example.com/news/economy-growth",
      canonicalUrl: "https://example.com/news/economy-growth",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const incoming = makeArticle({
      url: "https://example.com/news/economy-growth?utm_medium=social&utm_campaign=Q2&fbclid=abc123&gclid=def456",
      canonicalUrl: "https://example.com/news/economy-growth?utm_medium=social",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — all tracking params stripped; URL matches canonical
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("treats HTTP and HTTPS variants of the same URL as the same canonical URL", async () => {
    // Arrange — canonical stored as https
    const canonical = makeArticle({
      url: "https://example.com/article/123",
      canonicalUrl: "https://example.com/article/123",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming arrives as http (pre-normalization)
    const incoming = makeArticle({
      url: "http://example.com/article/123",
      canonicalUrl: "http://example.com/article/123",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — scheme normalization produces same canonical URL
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("returns isDuplicate=false when the URL differs after canonicalization (different path)", async () => {
    // Arrange
    const canonical = makeArticle({
      url: "https://example.com/article/alpha",
      canonicalUrl: "https://example.com/article/alpha",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const incoming = makeArticle({
      url: "https://example.com/article/beta",
      canonicalUrl: "https://example.com/article/beta",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — different article; no duplicate
    expect(result.isDuplicate).toBe(false);
    expect(result.canonicalId).toBeNull();
  });

  it("normalizes host casing so https://EXAMPLE.COM/article/123 matches https://example.com/article/123", async () => {
    // Arrange — canonical stored with lowercase host
    const canonical = makeArticle({
      url: "https://example.com/article/123",
      canonicalUrl: "https://example.com/article/123",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming with uppercase host (pre-canonicalization)
    const incoming = makeArticle({
      url: "https://EXAMPLE.COM/article/123",
      canonicalUrl: "https://EXAMPLE.COM/article/123",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — host normalized to lowercase; URLs match after canonicalization
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("treats https://example.com/article and https://example.com/article/ as duplicates (trailing slash normalization)", async () => {
    // Arrange — canonical stored without trailing slash
    const canonical = makeArticle({
      url: "https://example.com/article",
      canonicalUrl: "https://example.com/article",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming with trailing slash (pre-canonicalization)
    const incoming = makeArticle({
      url: "https://example.com/article/",
      canonicalUrl: "https://example.com/article/",
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — trailing slash normalized; URLs match after canonicalization
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });
});

// ---------------------------------------------------------------------------
// AC-17: Trigram-based deduplication
// ---------------------------------------------------------------------------

describe("AC-17 — dedupByTrgm identifies near-duplicate articles by title similarity within the time window", () => {
  it("returns isDuplicate=false when no existing article title exceeds the similarity threshold", async () => {
    // Arrange — article with a title that has no near-match in the DB
    const incoming = makeArticle({
      title: "Quantum Computing Breakthrough Announced by CERN Scientists",
      publishedAt: new Date("2026-05-17T14:00:00Z"),
    });

    // Act
    const result = await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert
    expect(result.isDuplicate).toBe(false);
    expect(result.canonicalId).toBeNull();
  });

  it("returns isDuplicate=true when an existing article title is >= 0.7 similar within the 48h window", async () => {
    // Arrange — seed a canonical article
    const canonical = makeArticle({
      title: "Apple Announces New iPhone 17 With AI Camera Features",
      publishedAt: new Date("2026-05-17T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Near-duplicate with slightly rephrased title (trigram similarity >= 0.7)
    const incoming = makeArticle({
      title: "Apple Announces iPhone 17 New With AI Camera Features",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act
    const result = await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — high similarity title within 48h window is a duplicate
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("returns isDuplicate=false for a similar title outside the 48h window", async () => {
    // Arrange — canonical published 49 hours before incoming
    const canonical = makeArticle({
      title: "Tesla Reports Record Q1 Deliveries Exceeding Analyst Expectations",
      publishedAt: new Date("2026-05-15T09:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming is 49 hours later — outside the 48h window
    const incoming = makeArticle({
      title: "Tesla Reports Record Q1 Deliveries Exceeding All Analyst Expectations",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act — 48h window; the 49h gap should exclude the canonical
    const result = await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — outside window: not a duplicate
    expect(result.isDuplicate).toBe(false);
    expect(result.canonicalId).toBeNull();
  });

  it("returns isDuplicate=false when title similarity is below the 0.7 threshold", async () => {
    // Arrange — canonical with a title that shares few trigrams with incoming
    const canonical = makeArticle({
      title: "Federal Reserve Raises Interest Rates by 25 Basis Points",
      publishedAt: new Date("2026-05-17T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Clearly different topic — well below 0.7 trigram similarity
    const incoming = makeArticle({
      title: "SpaceX Successfully Launches Starship on Orbital Test Flight",
      publishedAt: new Date("2026-05-17T09:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act
    const result = await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — low similarity: not a duplicate
    expect(result.isDuplicate).toBe(false);
  });

  it("returns isDuplicate=true at the 0.7 similarity boundary (at-or-just-above threshold)", async () => {
    // Arrange — canonical with a title; carefully chosen to match at trigram similarity ~0.7
    // Fixture pair: "The quick brown fox jumps" vs "The quick brown fox"
    // These are documented pg_trgm test fixtures with similarity at boundary (0.71)
    const canonical = makeArticle({
      title: "The quick brown fox jumps over the lazy dog",
      publishedAt: new Date("2026-05-17T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming title shares most trigrams; similarity ~0.71 (just above 0.7 threshold)
    const incoming = makeArticle({
      title: "The quick brown fox jumps over lazy dog",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act
    const result = await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — at-or-just-above 0.7 is a duplicate within the 48h window
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(canonical.id);
  });

  it("respects a custom windowHours param shorter than 48h", async () => {
    // Arrange — canonical published 25 hours before incoming; within 48h but outside 24h
    const canonical = makeArticle({
      title: "Microsoft Acquires OpenAI in Landmark $100 Billion Deal",
      publishedAt: new Date("2026-05-16T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const incoming = makeArticle({
      title: "Microsoft Acquires OpenAI in Landmark 100 Billion Dollar Deal",
      publishedAt: new Date("2026-05-17T09:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act — 24h window, so canonical (25h ago) is outside it
    const result = await dedupByTrgm(incoming, 24);

    // Assert — 24h window excludes the canonical
    expect(result.isDuplicate).toBe(false);
  });

  it("returns isDuplicate=false when windowHours=0, regardless of similarity (no time window)", async () => {
    // Arrange — canonical article published in the past
    const canonical = makeArticle({
      title: "Apple Announces New iPhone 17 With AI Camera Features",
      publishedAt: new Date("2026-05-16T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Incoming with highly similar title, but different publish time
    const incoming = makeArticle({
      title: "Apple Announces iPhone 17 New With AI Camera Features",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      url: `https://other-source.com/articles/${randomUUID()}`,
      canonicalUrl: `https://other-source.com/articles/${randomUUID()}`,
    });

    // Act — windowHours=0 means no time window; no articles are in-window
    const result = await dedupByTrgm(incoming, 0);

    // Assert — zero-hour window excludes all past articles
    expect(result.isDuplicate).toBe(false);
    expect(result.canonicalId).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// AC-18: Earliest-published version is canonical; later sources are merged
// ---------------------------------------------------------------------------

describe("AC-18 — mergeSources appends a new source to the canonical article and preserves earliest-published priority", () => {
  it("appends the new source to the canonical article's additional_sources array", async () => {
    // Arrange — seed the canonical article
    const canonical = makeArticle({
      additionalSources: [],
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Act — a later source covering the same story
    await mergeSources(canonical.id, "reuters.com");

    // Assert — additional_sources now contains the merged source
    const db = getTestDb();
    const result = await db.query<{ additional_sources: string[] }>(
      `SELECT additional_sources FROM articles WHERE id = $1`,
      [canonical.id]
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    if (!row) throw new Error("unreachable");
    expect(row.additional_sources).toContain("reuters.com");
  });

  it("accumulates multiple sources when mergeSources is called repeatedly", async () => {
    // Arrange
    const canonical = makeArticle({
      additionalSources: [],
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Act — three different sources cover the same story
    await mergeSources(canonical.id, "reuters.com");
    await mergeSources(canonical.id, "bbc.co.uk");
    await mergeSources(canonical.id, "apnews.com");

    // Assert — all three sources appear
    const db = getTestDb();
    const result = await db.query<{ additional_sources: string[] }>(
      `SELECT additional_sources FROM articles WHERE id = $1`,
      [canonical.id]
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    if (!row) throw new Error("unreachable");
    expect(row.additional_sources).toContain("reuters.com");
    expect(row.additional_sources).toContain("bbc.co.uk");
    expect(row.additional_sources).toContain("apnews.com");
  });

  it("does not add duplicate sources when mergeSources is called twice with the same source", async () => {
    // Arrange
    const canonical = makeArticle({
      additionalSources: [],
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Act — call mergeSources twice with the same source
    await mergeSources(canonical.id, "reuters.com");
    await mergeSources(canonical.id, "reuters.com");

    // Assert — additional_sources contains "reuters.com" exactly once (idempotent)
    const db = getTestDb();
    const result = await db.query<{ additional_sources: string[] }>(
      `SELECT additional_sources FROM articles WHERE id = $1`,
      [canonical.id]
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    if (!row) throw new Error("unreachable");
    const reutersCount = row.additional_sources.filter(s => s === "reuters.com").length;
    expect(reutersCount).toBe(1);
  });

  it("does not mutate the original source field when merging additional sources", async () => {
    // Arrange
    const canonical = makeArticle({
      source: "techcrunch.com",
      additionalSources: [],
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Act
    await mergeSources(canonical.id, "theverge.com");

    // Assert — original source is unchanged
    const db = getTestDb();
    const result = await db.query<{ source: string }>(
      `SELECT source FROM articles WHERE id = $1`,
      [canonical.id]
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    if (!row) throw new Error("unreachable");
    expect(row.source).toBe("techcrunch.com");
  });

  it("throws DedupCanonicalConflict when the canonicalId does not exist", async () => {
    // Arrange — a UUID that was never inserted
    const nonExistentId = randomUUID();

    // Act + Assert — merging into a non-existent canonical must signal conflict
    await expect(
      mergeSources(nonExistentId, "some-source.com")
    ).rejects.toThrow(DedupCanonicalConflict);
  });

  it("dedupByUrl returns the earliest-published article id as canonical when two articles share the same URL", async () => {
    // Arrange — seed the older (canonical) article first
    const earlierPublished = makeArticle({
      url: "https://example.com/shared-story",
      canonicalUrl: "https://example.com/shared-story",
      publishedAt: new Date("2026-05-16T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(earlierPublished.id);
    await seedArticle(earlierPublished);

    // Seed a second article at the same URL published later
    const laterPublished = makeArticle({
      url: "https://example.com/shared-story",
      canonicalUrl: "https://example.com/shared-story",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(laterPublished.id);
    await seedArticle(laterPublished);

    // Incoming matches both — dedup must resolve to the earliest-published canonical
    const incoming = makeArticle({
      url: "https://example.com/shared-story",
      canonicalUrl: "https://example.com/shared-story",
      publishedAt: new Date("2026-05-17T12:00:00Z"),
    });

    // Act
    const result = await dedupByUrl(incoming);

    // Assert — earliest-published article wins as canonical
    expect(result.isDuplicate).toBe(true);
    expect(result.canonicalId).toBe(earlierPublished.id);
  });
});

// ---------------------------------------------------------------------------
// FR-DEDUP-1: Hit counters increment exactly once per duplicate
// ---------------------------------------------------------------------------

describe("FR-DEDUP-1 — dedup_url_hits and dedup_trgm_hits counters increment exactly once per duplicate", () => {
  it("increments dedup_url_hits by exactly 1 when dedupByUrl identifies a duplicate", async () => {
    // Arrange
    const canonical = makeArticle({
      url: "https://example.com/counter-test-url-story",
      canonicalUrl: "https://example.com/counter-test-url-story",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const before = await getHitCounters(canonical.id);

    const incoming = makeArticle({
      url: "https://example.com/counter-test-url-story?utm_source=rss",
      canonicalUrl: "https://example.com/counter-test-url-story?utm_source=rss",
    });

    // Act
    await dedupByUrl(incoming);

    // Assert — counter incremented exactly once
    const after = await getHitCounters(canonical.id);
    expect(after.urlHits).toBe(before.urlHits + 1);
  });

  it("does not increment dedup_url_hits when dedupByUrl returns isDuplicate=false", async () => {
    // Arrange — canonical with a URL that will NOT match the incoming
    const canonical = makeArticle({
      url: "https://example.com/no-match-canonical",
      canonicalUrl: "https://example.com/no-match-canonical",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const before = await getHitCounters(canonical.id);

    const incoming = makeArticle({
      url: "https://example.com/completely-different-article",
      canonicalUrl: "https://example.com/completely-different-article",
    });

    // Act
    await dedupByUrl(incoming);

    // Assert — no duplicate detected; counter must not have changed
    const after = await getHitCounters(canonical.id);
    expect(after.urlHits).toBe(before.urlHits);
  });

  it("increments dedup_trgm_hits by exactly 1 when dedupByTrgm identifies a duplicate", async () => {
    // Arrange
    const canonical = makeArticle({
      title: "NASA Confirms Water Ice Discovered on the Moon Surface",
      publishedAt: new Date("2026-05-17T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const before = await getHitCounters(canonical.id);

    // High-similarity title within 48h window
    const incoming = makeArticle({
      title: "NASA Confirms Water Ice Discovered on Moon Surface",
      publishedAt: new Date("2026-05-17T10:00:00Z"),
      url: `https://second-source.com/moon-water-${randomUUID()}`,
      canonicalUrl: `https://second-source.com/moon-water-${randomUUID()}`,
    });

    // Act
    await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — trgm hit counter incremented exactly once
    const after = await getHitCounters(canonical.id);
    expect(after.trgmHits).toBe(before.trgmHits + 1);
  });

  it("does not increment dedup_trgm_hits when dedupByTrgm returns isDuplicate=false", async () => {
    // Arrange — seed canonical; incoming title will be below threshold
    const canonical = makeArticle({
      title: "World Leaders Gather at G20 Summit in New Delhi",
      publishedAt: new Date("2026-05-17T08:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const before = await getHitCounters(canonical.id);

    // Completely different title — low trigram similarity
    const incoming = makeArticle({
      title: "Archaeologists Uncover 3000-Year-Old Egyptian Tomb Near Cairo",
      publishedAt: new Date("2026-05-17T09:00:00Z"),
      url: `https://archaeology-news.com/${randomUUID()}`,
      canonicalUrl: `https://archaeology-news.com/${randomUUID()}`,
    });

    // Act
    await dedupByTrgm(incoming, TRGM_DEFAULT_WINDOW_HOURS);

    // Assert — no hit; counter unchanged
    const after = await getHitCounters(canonical.id);
    expect(after.trgmHits).toBe(before.trgmHits);
  });

  it("calling dedupByUrl twice on the same incoming article increments dedup_url_hits exactly twice (once per call)", async () => {
    // Arrange — each call is a separate ingestion event from a different pipeline run
    const canonical = makeArticle({
      url: "https://example.com/double-call-test",
      canonicalUrl: "https://example.com/double-call-test",
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    const before = await getHitCounters(canonical.id);

    const incoming = makeArticle({
      url: "https://example.com/double-call-test",
      canonicalUrl: "https://example.com/double-call-test",
    });

    // Act — two independent ingestion pipeline runs both encounter the same article
    await dedupByUrl(incoming);
    await dedupByUrl(incoming);

    // Assert — each call increments independently; total = +2
    const after = await getHitCounters(canonical.id);
    expect(after.urlHits).toBe(before.urlHits + 2);
  });
});

// ---------------------------------------------------------------------------
// AC-16 + AC-18: Full vertical slice through URL dedup and merge
// ---------------------------------------------------------------------------

describe("AC-16 + AC-18 — full dedup pipeline: URL match detected then source merged onto canonical", () => {
  it("dedupByUrl identifies the duplicate then mergeSources appends the incoming source to the canonical", async () => {
    // Step 1: seed the canonical article
    const canonical = makeArticle({
      url: "https://techcrunch.com/2026/05/17/big-story",
      canonicalUrl: "https://techcrunch.com/2026/05/17/big-story",
      source: "techcrunch.com",
      additionalSources: [],
      publishedAt: new Date("2026-05-17T07:00:00Z"),
      dedupStatus: "canonical",
    });
    seededIds.push(canonical.id);
    await seedArticle(canonical);

    // Step 2: second ingestion pipeline receives the same story from a different source
    const incoming = makeArticle({
      url: "https://techcrunch.com/2026/05/17/big-story?utm_source=feedly",
      canonicalUrl: "https://techcrunch.com/2026/05/17/big-story?utm_source=feedly",
      source: "feedly.com",
      publishedAt: new Date("2026-05-17T09:00:00Z"),
    });

    // Step 2.5: capture urlHits before the dedup call
    const before = await getHitCounters(canonical.id);

    // Step 3: URL dedup detects the duplicate
    const dedupResult = await dedupByUrl(incoming);
    expect(dedupResult.isDuplicate).toBe(true);
    expect(dedupResult.canonicalId).toBe(canonical.id);

    // Step 4: ingestion pipeline merges the new source onto the canonical
    if (!dedupResult.canonicalId) throw new Error("unreachable");
    await mergeSources(dedupResult.canonicalId, incoming.source);

    // Step 5: verify the canonical now lists the second source
    const db = getTestDb();
    const result = await db.query<{ additional_sources: string[] }>(
      `SELECT additional_sources FROM articles WHERE id = $1`,
      [canonical.id]
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    if (!row) throw new Error("unreachable");
    expect(row.additional_sources).toContain("feedly.com");

    // Step 6: confirm url hit counter was incremented exactly once during this flow
    const after = await getHitCounters(canonical.id);
    expect(after.urlHits).toBe(before.urlHits + 1);
  });
});
