/**
 * feed-api — public API for article feed candidates, article details,
 * and rage-dismiss analytics.
 *
 * Architecture rules:
 *   - NO @anthropic-ai/* imports (read_path_isolation).
 *   - Dismissed articles excluded via SQL LEFT JOIN, not post-fetch filtering.
 *   - fetchCandidates accepts injectable checkRateLimit for testability.
 */

import { Pool } from "pg";
import {
  FeedQueryError,
  UnauthorizedFeedAccess,
} from "@shared-types/errors";
import type {
  NormalizedArticle,
  ArticleDetail,
  FeedPage,
  TopicRageRate,
} from "@shared-types/index";

export { FeedQueryError, UnauthorizedFeedAccess } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB pool singleton
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

function getDb(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("[feed-api] DATABASE_URL environment variable is not set.");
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
// Types
// ---------------------------------------------------------------------------

export interface Sql {
  text: string;
  values: unknown[];
}

interface FeedPageWithMeta extends FeedPage {
  emptyReason?: "no-articles-for-topics" | "all-swiped";
}

interface RateLimitCheck {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

interface FetchCandidatesOptions {
  checkRateLimit?: (userId: string, key: string) => Promise<RateLimitCheck>;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_LIMIT = 10;
const RAGE_DISMISS_THRESHOLD_MS = 2000;

// ---------------------------------------------------------------------------
// buildFeedQuery — pure function (architecture: LEFT JOIN for dismissed)
// ---------------------------------------------------------------------------

/**
 * Build a parameterised SQL query that returns feed-eligible articles for
 * a user's topics, excluding dismissed articles via LEFT JOIN.
 *
 * @param userId  The user's UUID (used for the dismissed exclusion join).
 * @param topics  The user's current topic list.
 * @returns       Sql object with text + values (no db execution).
 */
export function buildFeedQuery(userId: string, topics: string[]): Sql {
  const text = `
    SELECT
      a.id,
      a.url,
      a.canonical_url,
      a.title,
      a.body_excerpt,
      a.published_at,
      a.source,
      a.topic,
      a.additional_sources,
      a.dedup_status,
      a.summary,
      a.summary_failed,
      a.summary_failed_reason
    FROM articles a
    LEFT JOIN dismissed_articles da
      ON da.article_id = a.id
      AND da.user_id = $1
    LEFT JOIN saved_articles sa
      ON sa.article_id = a.id
      AND sa.user_id = $1
    WHERE a.topic = ANY($2::text[])
      AND a.dedup_status = 'canonical'
      AND a.summary_failed = false
      AND da.article_id IS NULL
      AND sa.article_id IS NULL
    ORDER BY a.published_at DESC
  `;

  return { text, values: [userId, topics] };
}

// ---------------------------------------------------------------------------
// Row mappers
// ---------------------------------------------------------------------------

interface ArticleRow {
  id: string;
  url: string;
  canonical_url: string;
  title: string;
  body_excerpt: string;
  published_at: Date;
  source: string;
  topic: string;
  additional_sources: string[];
  dedup_status: string;
  summary: string | null;
  summary_failed: boolean;
  summary_failed_reason: string | null;
}

function rowToNormalized(row: ArticleRow): NormalizedArticle {
  return {
    id: row.id,
    url: row.url,
    canonicalUrl: row.canonical_url,
    title: row.title,
    bodyExcerpt: row.body_excerpt,
    publishedAt: row.published_at,
    source: row.source,
    topic: row.topic as NormalizedArticle["topic"],
    additionalSources: row.additional_sources ?? [],
    dedupStatus: row.dedup_status as "canonical" | "duplicate" | "pending",
    summary: row.summary,
    summaryFailed: row.summary_failed,
    summaryFailedReason: row.summary_failed_reason,
  };
}

// ---------------------------------------------------------------------------
// User lookup helper
// ---------------------------------------------------------------------------

async function getUserTopics(userId: string): Promise<string[] | null> {
  const db = getDb();
  const res = await db.query<{ topics: string[] | null }>(
    `SELECT topics FROM users WHERE id = $1`,
    [userId]
  );
  const row = res.rows[0];
  if (!row) return null;
  return row.topics ?? [];
}

// ---------------------------------------------------------------------------
// fetchCandidates helpers
// ---------------------------------------------------------------------------

async function countEligibleArticles(
  topics: string[]
): Promise<number> {
  const db = getDb();
  const res = await db.query<{ count: string }>(
    `SELECT COUNT(*) AS count
     FROM articles a
     WHERE a.topic = ANY($1::text[])
       AND a.dedup_status = 'canonical'
       AND a.summary_failed = false`,
    [topics]
  );
  return parseInt(res.rows[0]?.count ?? "0", 10);
}

function applyPaginationToQuery(
  baseQuery: Sql,
  cursor: string | null | undefined,
  limit: number
): Sql {
  let text = baseQuery.text.trimEnd();
  const values: unknown[] = [...baseQuery.values];

  if (cursor) {
    const orderIdx = text.toUpperCase().lastIndexOf("ORDER BY");
    const beforeOrder = text.slice(0, orderIdx);
    const fromOrder = text.slice(orderIdx);
    values.push(new Date(cursor));
    text = beforeOrder + `AND a.published_at < $${values.length}\n    ` + fromOrder;
  }

  values.push(limit + 1);
  text += `\n    LIMIT $${values.length}`;

  return { text, values };
}

function buildNextCursor(row: ArticleRow | undefined): string | null {
  if (!row) return null;
  return row.published_at instanceof Date
    ? row.published_at.toISOString()
    : String(row.published_at);
}

// ---------------------------------------------------------------------------
// fetchCandidates
// ---------------------------------------------------------------------------

/**
 * Returns a paginated FeedPage of feed-eligible articles for a user.
 * Throws UnauthorizedFeedAccess if userId does not exist.
 * Throws FeedQueryError if rate-limiter denies the request.
 */
export async function fetchCandidates(
  userId: string,
  cursor?: string | null,
  limit = DEFAULT_LIMIT,
  opts?: FetchCandidatesOptions
): Promise<FeedPageWithMeta> {
  const db = getDb();

  const topics = await getUserTopics(userId);
  if (topics === null) {
    throw new UnauthorizedFeedAccess();
  }

  if (opts?.checkRateLimit) {
    const result = await opts.checkRateLimit(userId, "feed:candidates");
    if (!result.allowed) {
      throw new FeedQueryError("Rate limit exceeded for feed:candidates");
    }
  }

  if (topics.length === 0) {
    return { items: [], nextCursor: null, total: 0, emptyReason: "no-articles-for-topics" };
  }

  const totalEligible = await countEligibleArticles(topics);
  const paginatedQuery = applyPaginationToQuery(buildFeedQuery(userId, topics), cursor, limit);

  const res = await db.query<ArticleRow>(paginatedQuery.text, paginatedQuery.values);
  const hasMore = res.rows.length > limit;
  const pageRows = hasMore ? res.rows.slice(0, limit) : res.rows;
  const items = pageRows.map(rowToNormalized);

  if (items.length === 0) {
    const emptyReason = totalEligible === 0
      ? ("no-articles-for-topics" as const)
      : ("all-swiped" as const);
    return { items: [], nextCursor: null, total: 0, emptyReason };
  }

  const nextCursor = hasMore ? buildNextCursor(pageRows[pageRows.length - 1]) : null;
  return { items, nextCursor, total: items.length };
}

// ---------------------------------------------------------------------------
// fetchArticleById
// ---------------------------------------------------------------------------

/**
 * Returns the ArticleDetail for a given article id, or null if not found.
 * Does not require authentication.
 */
export async function fetchArticleById(
  articleId: string
): Promise<ArticleDetail | null> {
  const db = getDb();

  // Validate UUID format — returns null for malformed ids
  const UUID_RE =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!UUID_RE.test(articleId)) {
    return null;
  }

  const res = await db.query<ArticleRow>(
    `SELECT
       id, url, canonical_url, title, body_excerpt, published_at,
       source, topic, additional_sources, dedup_status,
       summary, summary_failed, summary_failed_reason
     FROM articles
     WHERE id = $1`,
    [articleId]
  );

  const row = res.rows[0];
  if (!row) return null;

  return {
    ...rowToNormalized(row),
    readTimeMinutes: Math.max(
      1,
      Math.ceil((row.body_excerpt?.length ?? 0) / 1000)
    ),
  };
}

// ---------------------------------------------------------------------------
// logRageDismissEvent
// ---------------------------------------------------------------------------

/**
 * Persists a swipe_events row.
 * rage_dismiss is true when deltaMs < RAGE_DISMISS_THRESHOLD_MS (2000ms).
 */
export async function logRageDismissEvent(
  userId: string,
  articleId: string,
  deltaMs: number
): Promise<void> {
  const db = getDb();
  const rageDismiss = deltaMs < RAGE_DISMISS_THRESHOLD_MS;

  await db.query(
    `INSERT INTO swipe_events (user_id, article_id, delta_ms, rage_dismiss)
     VALUES ($1, $2, $3, $4)`,
    [userId, articleId, deltaMs, rageDismiss]
  );
}

// ---------------------------------------------------------------------------
// getRageDismissAggregateByTopic
// ---------------------------------------------------------------------------

/**
 * Returns TopicRageRate[] — one entry per topic that has swipe events for
 * the given user.
 * rageRate = count(rage_dismiss=true) / count(*) per topic.
 */
export async function getRageDismissAggregateByTopic(
  userId: string
): Promise<TopicRageRate[]> {
  const db = getDb();

  const res = await db.query<{
    topic: string;
    rage_count: string;
    total_count: string;
  }>(
    `SELECT
       a.topic,
       COUNT(*) FILTER (WHERE se.rage_dismiss = true) AS rage_count,
       COUNT(*) AS total_count
     FROM swipe_events se
     JOIN articles a ON a.id = se.article_id
     WHERE se.user_id = $1
     GROUP BY a.topic`,
    [userId]
  );

  return res.rows.map((row) => {
    const total = parseInt(row.total_count, 10);
    const rage = parseInt(row.rage_count, 10);
    return {
      topic: row.topic,
      rageRate: total > 0 ? rage / total : 0,
      sampleCount: total,
    };
  });
}
