/**
 * Tracking-based migration runner for NewsApp.
 *
 * Usage:
 *   DATABASE_URL=... node scripts/migrate.mjs
 *   DATABASE_URL=... node scripts/migrate.mjs --reset
 *   DATABASE_URL=... pnpm migrate
 *
 * Differences vs scripts/apply-migrations.mjs:
 *   - Maintains a _migrations(filename, applied_at) tracking table.
 *   - Skips already-applied migrations (idempotent on a populated DB).
 *   - Applies each unapplied migration in its own transaction.
 *
 * Apply order is load-bearing — articles base table must exist before any
 * module that FKs into it. The MIGRATIONS list below is the canonical order;
 * we do NOT glob the directory because lexical order across nested dirs would
 * be wrong (saved-store < articles by path).
 */

import { readFileSync } from "node:fs";
import pg from "pg";

/** @type {ReadonlyArray<{ filename: string, path: string, description: string }>} */
const MIGRATIONS = [
  {
    filename: "auth_session__001_init.sql",
    path: "src/server/auth/session/migrations/001_init.sql",
    description: "auth-session: users + sessions",
  },
  {
    filename: "db__000_articles.sql",
    path: "src/server/db/migrations/000_articles.sql",
    description: "db: canonical articles table",
  },
  {
    filename: "prefs__001_init.sql",
    path: "src/server/prefs/migrations/001_init.sql",
    description: "user-prefs: users.topics jsonb",
  },
  {
    filename: "dedup__001_init.sql",
    path: "src/server/dedup/migrations/001_init.sql",
    description: "dedup: hit-counter tables",
  },
  {
    filename: "saved_store__001_init.sql",
    path: "src/server/stores/saved/migrations/001_init.sql",
    description: "saved-store: saved_articles",
  },
  {
    filename: "dismissed_store__001_init.sql",
    path: "src/server/stores/dismissed/migrations/001_init.sql",
    description: "dismissed-store: dismissed_articles",
  },
  {
    filename: "feed_api__001_init.sql",
    path: "src/server/api/feed/migrations/001_init.sql",
    description: "feed-api: swipe_events",
  },
  {
    filename: "cost_monitor__001_init.sql",
    path: "src/server/cost-monitor/migrations/001_init.sql",
    description: "cost-monitor: claude_spend_daily",
  },
];

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("[migrate] DATABASE_URL not set");
  process.exit(1);
}

const reset = process.argv.includes("--reset");

const pool = new pg.Pool({ connectionString });

async function ensureTrackingTable() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      filename   text        PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT NOW()
    )
  `);
}

async function getAppliedFilenames() {
  const { rows } = await pool.query("SELECT filename FROM _migrations");
  return new Set(rows.map((r) => r.filename));
}

async function applyMigration(m) {
  const sql = readFileSync(m.path, "utf8");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("INSERT INTO _migrations (filename) VALUES ($1)", [m.filename]);
    await client.query("COMMIT");
    console.log(`[migrate] applied  ${m.filename}  (${m.description})`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

async function main() {
  if (reset) {
    console.warn("[migrate] --reset: dropping public schema");
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
  }

  await ensureTrackingTable();
  const applied = await getAppliedFilenames();

  let applyCount = 0;
  for (const m of MIGRATIONS) {
    if (applied.has(m.filename)) {
      console.log(`[migrate] skip     ${m.filename}  (already applied)`);
      continue;
    }
    await applyMigration(m);
    applyCount += 1;
  }

  console.log(`[migrate] done — applied ${applyCount} migration(s), ${MIGRATIONS.length - applyCount} skipped`);
}

main()
  .catch((err) => {
    console.error(`[migrate] FAILED: ${err?.message ?? err}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
