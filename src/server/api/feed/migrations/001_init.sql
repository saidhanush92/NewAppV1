-- Migration 001 — feed-api: swipe_events table
-- Owner: feed-api module
-- Depends on: auth-session 001_init.sql (users table), db/000_articles.sql (articles table)

-- swipe_events: records per-swipe timing data for rage-dismiss analytics
CREATE TABLE IF NOT EXISTS swipe_events (
  id           bigserial   PRIMARY KEY,
  user_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id   uuid        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  delta_ms     integer     NOT NULL,
  rage_dismiss boolean     NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS swipe_events_user_id_idx ON swipe_events (user_id);
CREATE INDEX IF NOT EXISTS swipe_events_article_id_idx ON swipe_events (article_id);
