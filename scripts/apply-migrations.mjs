/**
 * Node-runnable version of apply-migrations.ts — no tsx required.
 * Usage:
 *   DATABASE_URL=... node scripts/apply-migrations.mjs
 *   DATABASE_URL=... node scripts/apply-migrations.mjs --reset
 *
 * Order is load-bearing: articles must exist before any FK consumer.
 */

import { readFileSync } from "node:fs";
import pg from "pg";

const MIGRATIONS = [
  ["auth-session: users + sessions",          "src/server/auth/session/migrations/001_init.sql"],
  ["db: canonical articles table",            "src/server/db/migrations/000_articles.sql"],
  ["user-prefs: users.topics jsonb",          "src/server/prefs/migrations/001_init.sql"],
  ["dedup: hit-counter tables",               "src/server/dedup/migrations/001_init.sql"],
  ["saved-store: saved_articles",             "src/server/stores/saved/migrations/001_init.sql"],
  ["dismissed-store: dismissed_articles",     "src/server/stores/dismissed/migrations/001_init.sql"],
  ["feed-api: swipe_events",                  "src/server/api/feed/migrations/001_init.sql"],
  ["cost-monitor: claude_spend_daily",         "src/server/cost-monitor/migrations/001_init.sql"],
];

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL not set");
  process.exit(1);
}
const reset = process.argv.includes("--reset");

const pool = new pg.Pool({ connectionString });
try {
  if (reset) {
    console.warn("[apply-migrations] --reset: dropping public schema");
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
  }
  for (const [name, path] of MIGRATIONS) {
    const sql = readFileSync(path, "utf8");
    console.log(`[apply-migrations] applying ${name}`);
    await pool.query(sql);
  }
  console.log("[apply-migrations] done");
} catch (err) {
  console.error(`[apply-migrations] FAILED: ${err?.message ?? err}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
