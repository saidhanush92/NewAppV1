# NewsApp Database Migrations

## Layout

Migrations live next to the modules that own them:

```
src/server/auth/session/migrations/001_init.sql      users, sessions
src/server/db/migrations/000_articles.sql            articles (canonical)
src/server/prefs/migrations/001_init.sql             users.topics jsonb (ALTER)
src/server/dedup/migrations/001_init.sql             dedup_url_hits, dedup_trgm_hits
src/server/stores/saved/migrations/001_init.sql      saved_articles
src/server/stores/dismissed/migrations/001_init.sql  dismissed_articles
src/server/api/feed/migrations/001_init.sql          swipe_events
src/server/cost-monitor/migrations/001_init.sql      claude_spend_daily
```

The apply order is load-bearing: `articles` must exist before any FK consumer
(`saved_articles`, `dismissed_articles`, `swipe_events`, `dedup_*`), and
`users` must exist before `users.topics` is altered and before per-user FKs.

The canonical order is hardcoded in `scripts/migrate.mjs` — we deliberately do
NOT glob the directory because lexical order across nested paths would be
wrong (`auth/session/...001_init` lexically sorts after `db/...000_articles`,
but `saved-store/001_init` would sort before `dismissed-store/001_init` only
by accident).

## Running

```bash
# Apply any pending migrations against $DATABASE_URL
DATABASE_URL=postgres://... pnpm migrate

# Drop the public schema first, then apply everything (CI / fresh DB / tests)
DATABASE_URL=postgres://... pnpm migrate:reset
```

The runner:
1. Connects via `DATABASE_URL` (required — fails fast if unset).
2. Creates a `_migrations(filename, applied_at)` tracking table if it doesn't
   exist.
3. For each migration in canonical order, skips if `filename` is already in
   `_migrations`, otherwise applies the SQL inside a transaction and records
   the row.

Each migration file uses `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT
EXISTS` so re-running is harmless even if the tracking table is lost.

## Adding a new migration

1. Drop the SQL file under the owning module's `migrations/` directory.
2. Use `IF NOT EXISTS` for every `CREATE` / `CREATE INDEX` / `CREATE EXTENSION`.
3. Append an entry to `MIGRATIONS` in `scripts/migrate.mjs`. Pick a `filename`
   that uniquely identifies it (we use `<module>__<original_filename>` to
   disambiguate the many `001_init.sql` files).
4. If the new table FKs into something, place its entry AFTER the referenced
   table's entry.

## Legacy runner

`scripts/apply-migrations.mjs` and `scripts/apply-migrations.ts` are the
pre-tracking, replay-everything-every-time runners. They are kept for
backwards compatibility with CI scripts that reference them; `pnpm migrate`
is the new entrypoint and should be preferred.
