-- Migration 000 — canonical articles table
-- Owner: shared schema layer (not owned by any single module)
-- Reason: saved-store, dismissed-store, dedup, feed-api, summarizer all read
--         from articles. Owning it in one module forced the rest to either ALTER
--         it ambiently (dedup) or store article IDs as text without a FK
--         (saved-store). Promoting it to a shared base migration fixes both.
--
-- Apply order: this migration MUST run before saved-store, dismissed-store,
-- dedup, feed-api migrations. The auth-session migration is independent.
--
-- Required extensions are enabled by the auth-session migration (pgcrypto,
-- pg_trgm). If running articles in isolation, run those CREATE EXTENSION
-- statements first.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS articles (
  id                    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  url                   text        NOT NULL,
  canonical_url         text        NOT NULL DEFAULT '',
  title                 text        NOT NULL,
  body_excerpt          text        NOT NULL DEFAULT '',
  published_at          timestamptz NOT NULL,
  source                text        NOT NULL DEFAULT '',
  topic                 text        NOT NULL DEFAULT '',
  raw_source            text        NOT NULL DEFAULT '',
  additional_sources    text[]      NOT NULL DEFAULT '{}',
  dedup_status          text        NOT NULL DEFAULT 'pending',
  summary               text,
  summary_failed        boolean     NOT NULL DEFAULT false,
  summary_failed_reason text,
  created_at            timestamptz NOT NULL DEFAULT NOW()
);

-- canonical_url is NOT UNIQUE intentionally — dedup module inserts duplicates
-- then flags via dedup_status. UNIQUE would force reject-at-insert, breaking
-- the flag-after-insert pattern. See architecture.md §dedup.
CREATE INDEX IF NOT EXISTS articles_canonical_url_idx ON articles (canonical_url);

-- Trigram GIN index for pg_trgm similarity queries on title (dedup hot path).
CREATE INDEX IF NOT EXISTS articles_title_trgm_idx ON articles USING gin (title gin_trgm_ops);

-- Feed hot path: scan recent non-failed articles, ordered by recency.
CREATE INDEX IF NOT EXISTS articles_published_at_idx ON articles (published_at DESC)
  WHERE summary_failed = false;
