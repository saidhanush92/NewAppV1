-- Migration: 001_init — saved_articles table
-- Owner: saved-store module
-- Apply order: requires src/server/db/migrations/000_articles.sql
--              and src/server/auth/session/migrations/001_init.sql to have run.
--
-- Sprint G7A normalization: article_id was previously text to support
-- prefixed test-fixture IDs. That justification was a test-contamination
-- artifact, not a product constraint. Real ingestion produces uuids;
-- tests now use bare randomUUID() values that satisfy the FK.

CREATE TABLE IF NOT EXISTS saved_articles (
  user_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id uuid        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  saved_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, article_id)
);

CREATE INDEX IF NOT EXISTS saved_articles_user_id_saved_at_idx
  ON saved_articles (user_id, saved_at DESC, article_id DESC);
