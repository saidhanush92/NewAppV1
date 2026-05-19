-- Migration 001 — cost-monitor: claude_spend_daily table
-- Owner: cost-monitor module
-- Apply order: independent (no FKs to other tables).
--
-- One row per UTC date. recordSpend() upserts with ON CONFLICT (date) accumulating
-- total_usd and articles_summarized. The 30-day rolling read in queryDailyRow()
-- relies on date being the PK / unique column.

CREATE TABLE IF NOT EXISTS claude_spend_daily (
  date                 date           PRIMARY KEY,
  total_usd            numeric(12,4)  NOT NULL DEFAULT 0,
  articles_summarized  integer        NOT NULL DEFAULT 0
);

-- Range scan for rolling 30-day window (queryDailyRow WHERE date BETWEEN ...).
CREATE INDEX IF NOT EXISTS claude_spend_daily_date_idx ON claude_spend_daily (date);
