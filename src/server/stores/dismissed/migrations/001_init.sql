-- Migration: dismissed_articles table
-- Module: dismissed-store
-- Gate 7: reference vertical slice

CREATE TABLE IF NOT EXISTS dismissed_articles (
  user_id       uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  article_id    uuid        NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  dismissed_at  timestamptz NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, article_id)
);

CREATE INDEX IF NOT EXISTS dismissed_articles_user_id_idx
  ON dismissed_articles (user_id);
