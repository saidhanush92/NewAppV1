/**
 * Shared test database helper — Gate 7 integration tests.
 *
 * Provides a single pg.Pool connected to the DATABASE_URL configured in the
 * test environment (set by the harness CI postgres service or a local .env).
 *
 * Usage:
 *   import { getTestDb, teardownTestDb } from '../helpers/db';
 *   const db = getTestDb();
 *   await db.query('SELECT 1');
 *   // in afterAll:
 *   await teardownTestDb();
 *
 * Security note: DATABASE_URL is read from the environment only — never
 * hardcoded (architecture.rules.yaml §secrets).
 *
 * This file is owned by the test harness, NOT by any single module.
 * Module-specific seeds belong in that module's test beforeAll.
 */

import { Pool, type QueryResult } from "pg";

// ---------------------------------------------------------------------------
// Pool singleton
// ---------------------------------------------------------------------------

let pool: Pool | null = null;

/**
 * Returns the shared test pool, creating it on first call.
 * Throws immediately if DATABASE_URL is not set so tests fail fast with a
 * clear message rather than a cryptic connection timeout.
 */
export function getTestDb(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "[test/helpers/db] DATABASE_URL environment variable is not set. " +
        "Set it in .env.local or in the CI secrets before running integration tests."
    );
  }

  pool = new Pool({
    connectionString,
    // Keep the pool small for test isolation — tests run serially within a file.
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
  });

  return pool;
}

/**
 * Closes the pool and clears the singleton.
 * Call in afterAll to release Postgres connections and allow vitest to exit.
 */
export async function teardownTestDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Convenience wrapper that delegates to Pool.query and preserves the typed
 * result. Tests may also destructure rows directly.
 */
export async function query<T extends Record<string, unknown>>(
  text: string,
  values?: unknown[]
): Promise<QueryResult<T>> {
  return getTestDb().query<T>(text, values);
}

/**
 * Seed an articles row so dependent tables (saved_articles, dismissed_articles,
 * swipe_events) can satisfy their FK→articles(id) constraints.
 *
 * Returns the article id. Pass an explicit uuid via `id` to control fixtures
 * deterministically; otherwise the DB generates one.
 */
export async function seedArticle(opts: {
  id?: string;
  title?: string;
  url?: string;
  topic?: string;
  summaryFailed?: boolean;
  dedupStatus?: "canonical" | "duplicate" | "pending";
} = {}): Promise<string> {
  const db = getTestDb();
  const id = opts.id ?? (await db.query<{ uuid: string }>("SELECT gen_random_uuid() AS uuid")).rows[0]!.uuid;
  const url = opts.url ?? `https://test.example/article/${id}`;
  const title = opts.title ?? `Test article ${id.slice(0, 8)}`;
  const topic = opts.topic ?? "helper-default-topic";
  const summaryFailed = opts.summaryFailed === true;
  const dedupStatus = opts.dedupStatus ?? "canonical";
  const summary = summaryFailed ? null : `Summary for ${id.slice(0, 8)}`;

  await db.query(
    `INSERT INTO articles
       (id, url, canonical_url, title, body_excerpt, published_at,
        source, topic, raw_source, additional_sources, dedup_status,
        summary, summary_failed)
     VALUES
       ($1, $2, $2, $3, 'Test body excerpt.', NOW(),
        'TestSource', $4, 'test', '{}', $5,
        $6, $7)
     ON CONFLICT (id) DO NOTHING`,
    [id, url, title, topic, dedupStatus, summary, summaryFailed]
  );
  return id;
}
