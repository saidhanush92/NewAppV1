/**
 * cost-monitor — public API for tracking and enforcing Claude API spend.
 *
 * State owner: claude_spend_daily (Postgres table via pg Pool).
 *
 * AC-21: Daily Claude spend is monitored; rolling 30-day total exceeding $30
 *        triggers a warning event (no hard block in V1).
 * AC-COST: Daily spend cap enforced at $25 (~83% of $30/month target).
 *          checkBudget returns capped=true at/above $25.
 *
 * Note: pg Pool is lazily initialised inside an async factory so that
 * vitest's vi.mock("pg") factory runs after MockPool is defined in the
 * test body, avoiding temporal-dead-zone errors from hoisting.
 */

import { EventEmitter } from "events";
import type { Pool as PgPool } from "pg";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DAILY_CAP_USD = 25;
const ROLLING_30D_WARNING_USD = 30;

// ---------------------------------------------------------------------------
// Event emitter — public export
// ---------------------------------------------------------------------------

export const costMonitorEvents = new EventEmitter();

// ---------------------------------------------------------------------------
// Custom error
// ---------------------------------------------------------------------------

export class CostCapExceeded extends Error {
  readonly usd: number;

  constructor(usd: number) {
    super(
      `Daily spend cap exceeded: $${usd.toFixed(4)} >= $${DAILY_CAP_USD} budget cap`
    );
    this.name = "CostCapExceeded";
    this.usd = usd;
    Object.setPrototypeOf(this, CostCapExceeded.prototype);
  }
}

// ---------------------------------------------------------------------------
// Internal pool singleton
// Lazy async init so vi.mock("pg") factory runs after MockPool is defined.
// ---------------------------------------------------------------------------

let pool: PgPool | null = null;

async function getDb(): Promise<PgPool> {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "[cost-monitor] DATABASE_URL environment variable is not set."
    );
  }

  // Dynamic import so the pg mock factory fires AFTER the test body has run
  // and MockPool is initialised (avoids temporal-dead-zone from vi.mock hoisting).
  const { Pool } = await import("pg");
  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  return pool;
}

// ---------------------------------------------------------------------------
// Input validation helpers
// ---------------------------------------------------------------------------

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function validateDate(dateUtc: string): void {
  if (!ISO_DATE_RE.test(dateUtc) || isNaN(new Date(dateUtc).getTime())) {
    throw new Error(
      `[cost-monitor] Invalid dateUtc: "${dateUtc}". Expected ISO date string (YYYY-MM-DD).`
    );
  }
}

function validateUsd(usd: number): void {
  if (isNaN(usd)) {
    throw new Error("[cost-monitor] usd must not be NaN.");
  }
  if (usd < 0) {
    throw new Error(`[cost-monitor] usd must be >= 0, got ${usd}.`);
  }
}

function validateArticlesSummarized(articles: number): void {
  if (articles < 0) {
    throw new Error(
      `[cost-monitor] articlesSummarized must be >= 0, got ${articles}.`
    );
  }
}

// ---------------------------------------------------------------------------
// Internal query helpers
// ---------------------------------------------------------------------------

interface DailyRow {
  total_usd: number;
  rolling_30d_usd: number;
  articles_summarized: number;
}

async function queryDailyRow(dateUtc: string): Promise<DailyRow> {
  const db = await getDb();

  const result = await db.query<DailyRow>(
    `SELECT
       COALESCE(SUM(total_usd) FILTER (WHERE date = $1), 0)          AS total_usd,
       COALESCE(SUM(total_usd) FILTER (WHERE date > ($1::date - INTERVAL '30 days') AND date <= $1::date), 0) AS rolling_30d_usd,
       COALESCE(SUM(articles_summarized) FILTER (WHERE date = $1), 0) AS articles_summarized
     FROM claude_spend_daily
     WHERE date >= ($1::date - INTERVAL '30 days')
       AND date <= $1::date`,
    [dateUtc]
  );

  const row = result.rows[0];
  return {
    total_usd: Number(row?.total_usd ?? 0),
    rolling_30d_usd: Number(row?.rolling_30d_usd ?? 0),
    articles_summarized: Number(row?.articles_summarized ?? 0),
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Records a Claude API spend entry for the given UTC date.
 *
 * Upserts into claude_spend_daily, accumulating totals.
 * Emits `daily-cost-warning` when rolling 30-day total exceeds $30.
 * Emits `daily-cost-warning` and `daily-cost-hard-stop` when daily spend
 * meets or exceeds the $25 cap.
 * Does NOT throw CostCapExceeded on record — V1 is warn-only.
 */
export async function recordSpend(
  dateUtc: string,
  usd: number,
  articlesSummarized: number
): Promise<void> {
  validateDate(dateUtc);
  validateUsd(usd);
  validateArticlesSummarized(articlesSummarized);

  const db = await getDb();

  await db.query(
    `INSERT INTO claude_spend_daily (date, total_usd, articles_summarized)
     VALUES ($1, $2, $3)
     ON CONFLICT (date) DO UPDATE
       SET total_usd           = claude_spend_daily.total_usd + EXCLUDED.total_usd,
           articles_summarized = claude_spend_daily.articles_summarized + EXCLUDED.articles_summarized`,
    [dateUtc, usd, articlesSummarized]
  );

  // Read back updated totals to evaluate threshold events
  const row = await queryDailyRow(dateUtc);
  const dailyUsd = row.total_usd;
  const rolling30dUsd = row.rolling_30d_usd;

  // AC-21: rolling 30-day warning (no hard block in V1)
  if (rolling30dUsd > ROLLING_30D_WARNING_USD) {
    costMonitorEvents.emit("daily-cost-warning", {
      usd: rolling30dUsd,
      threshold: ROLLING_30D_WARNING_USD,
    });
  }

  // AC-COST: daily cap events
  if (dailyUsd >= DAILY_CAP_USD) {
    costMonitorEvents.emit("daily-cost-warning", {
      usd: dailyUsd,
      threshold: DAILY_CAP_USD,
    });
    costMonitorEvents.emit("daily-cost-hard-stop", { usd: dailyUsd });
  }
}

/**
 * Returns the current daily spend and whether the daily cap has been reached.
 *
 * `capped` is true when usd >= $25 (AC-COST daily cap threshold).
 * `usd` reflects only the current day — not the rolling 30-day total.
 *
 * Also emits `daily-cost-warning` when the rolling 30-day total exceeds $30
 * (AC-21: warn-only, no hard block in V1).
 */
export async function checkBudget(
  dateUtc: string
): Promise<{ usd: number; capped: boolean }> {
  validateDate(dateUtc);

  const row = await queryDailyRow(dateUtc);
  const usd = row.total_usd;
  const capped = usd >= DAILY_CAP_USD;
  const rolling30dUsd = row.rolling_30d_usd;

  // AC-21: rolling 30-day warning on read path (catches cases where spend was
  // recorded for past dates and the rolling total only becomes apparent on check)
  if (rolling30dUsd > ROLLING_30D_WARNING_USD) {
    costMonitorEvents.emit("daily-cost-warning", {
      usd: rolling30dUsd,
      threshold: ROLLING_30D_WARNING_USD,
    });
  }

  return { usd, capped };
}

// ---------------------------------------------------------------------------
// Selectors — cost.todayUsd, cost.rolling30dUsd, cost.capped
// ---------------------------------------------------------------------------

interface CostSelectors {
  "cost.todayUsd": number;
  "cost.rolling30dUsd": number;
  "cost.capped": boolean;
}

/**
 * Returns selector values derived from persisted spend rows for the given date.
 */
export async function getSelectors(dateUtc: string): Promise<CostSelectors> {
  validateDate(dateUtc);

  const row = await queryDailyRow(dateUtc);

  return {
    "cost.todayUsd": row.total_usd,
    "cost.rolling30dUsd": row.rolling_30d_usd,
    "cost.capped": row.total_usd >= DAILY_CAP_USD,
  };
}
