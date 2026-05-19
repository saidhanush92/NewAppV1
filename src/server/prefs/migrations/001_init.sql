-- Migration 001 — user-prefs: add topics column to users table
-- Owner: user-prefs module
-- Depends on: auth-session migration 001_init.sql (users table must exist)

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS topics jsonb;
