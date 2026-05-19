-- Migration 001 — auth-session: users + sessions tables
-- Owner: auth-session module
-- Requires: pgcrypto extension (for gen_random_uuid())

-- Enable required extensions (idempotent)
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Users table (owned by auth-session; extended by user-prefs for topics/onboarded_at)
CREATE TABLE IF NOT EXISTS users (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email        text        NOT NULL UNIQUE,
  last_login_at timestamptz,
  onboarded_at  timestamptz
);

-- Sessions table
CREATE TABLE IF NOT EXISTS sessions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token        text        NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT NOW(),
  expires_at   timestamptz NOT NULL,
  last_seen_at timestamptz
);

-- Index for token lookups (hot path: readSession)
CREATE INDEX IF NOT EXISTS sessions_token_idx ON sessions (token);
-- Index for per-user session queries (invalidation, multi-session)
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);
