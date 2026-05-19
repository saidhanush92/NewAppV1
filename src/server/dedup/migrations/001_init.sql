-- Migration 001 — dedup module: hit counter tables
-- Owner: dedup module
-- Apply order: requires src/server/db/migrations/000_articles.sql to have run
--              (articles table + canonical_url index + title trigram index live there).
--
-- Sprint G7A normalization: this migration previously ALTERed articles and
-- created a text=uuid operator workaround. Both moved/removed when articles
-- got promoted to a canonical base migration with a uuid PK.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- dedup_url_hits: one row per URL duplicate detected (counter via COUNT)
CREATE TABLE IF NOT EXISTS dedup_url_hits (
  id           bigserial   PRIMARY KEY,
  canonical_id uuid        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  detected_at  timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS dedup_url_hits_canonical_id_idx ON dedup_url_hits (canonical_id);

-- dedup_trgm_hits: one row per trigram duplicate detected (counter via COUNT)
CREATE TABLE IF NOT EXISTS dedup_trgm_hits (
  id           bigserial   PRIMARY KEY,
  canonical_id uuid        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  detected_at  timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS dedup_trgm_hits_canonical_id_idx ON dedup_trgm_hits (canonical_id);
