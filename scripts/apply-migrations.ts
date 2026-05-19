/**
 * Apply all module migrations to DATABASE_URL in the canonical order.
 *
 * Order is load-bearing: articles base table must exist before any module
 * that FKs into it. Run via `pnpm tsx scripts/apply-migrations.ts`.
 *
 * For a clean rebuild: prefix with `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`
 * via psql, or pass --reset on the CLI.
 */

import { readFileSync } from "node:fs";
import { Pool } from "pg";

const MIGRATIONS: ReadonlyArray<{ name: string; path: string }> = [
  { name: "auth-session: users + sessions", path: "src/server/auth/session/migrations/001_init.sql" },
  { name: "db: canonical articles table",   path: "src/server/db/migrations/000_articles.sql" },
  { name: "user-prefs: users.topics jsonb", path: "src/server/prefs/migrations/001_init.sql" },
  { name: "dedup: hit-counter tables",      path: "src/server/dedup/migrations/001_init.sql" },
  { name: "saved-store: saved_articles",    path: "src/server/stores/saved/migrations/001_init.sql" },
  { name: "dismissed-store: dismissed_articles", path: "src/server/stores/dismissed/migrations/001_init.sql" },
  { name: "feed-api: swipe_events",         path: "src/server/api/feed/migrations/001_init.sql" },
  { name: "cost-monitor: claude_spend_daily", path: "src/server/cost-monitor/migrations/001_init.sql" },
];

async function main(): Promise<void> {
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("DATABASE_URL not set");
  }
  const reset = process.argv.includes("--reset");

  const pool = new Pool({ connectionString });
  try {
    if (reset) {
      console.warn("[apply-migrations] --reset: dropping public schema");
      await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
      await pool.query("CREATE SCHEMA public");
    }
    for (const m of MIGRATIONS) {
      const sql = readFileSync(m.path, "utf8");
      console.log(`[apply-migrations] applying ${m.name}`);
      await pool.query(sql);
    }
    console.log("[apply-migrations] done");
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[apply-migrations] FAILED: ${msg}`);
  process.exit(1);
});
