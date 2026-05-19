/**
 * Unit tests for the cost-monitor module.
 *
 * Phase: G7B — frozen seams, module-unit TDD.
 * ACs covered: AC-21, AC-COST.
 *
 * Mocking policy (dispatch mocking guidance):
 *   - NO mock of the module under test.
 *   - Postgres state (claude_spend_daily) is mocked via vi.mock("pg") with an
 *     in-memory query stub. The cost-monitor module is a state-owner with no
 *     declared integration_points — the only external boundary is the pg pool.
 *   - No HTTP, filesystem, or timer mocks beyond what budget-reset tests need.
 *   - vi fake timers used only for midnight-UTC reset edge case.
 *
 * These tests MUST fail until src/server/cost-monitor/index.ts exports the
 * real implementation. The file is currently an empty stub — RED phase.
 *
 * Public API under test (from frozen contract):
 *   recordSpend(dateUtc: string, usd: number, articlesSummarized: number): Promise<void>
 *   checkBudget(dateUtc: string): Promise<{ usd: number, capped: boolean }>
 *   CostCapExceeded (error class)
 *
 * AC-21 — Daily Claude spend is monitored and remains ≤ $30/month target:
 *   Given a daily Claude API usage roll-up job,
 *   When the daily total is computed from response usage data,
 *   Then a row is written to claude_spend_daily(date, total_usd, articles_summarized),
 *   and if the rolling 30-day total exceeds $30 a warning is logged (not a hard block in V1).
 *
 * AC-COST — Ingestion service enforces daily spend cap at $25:
 *   Given the ingestion service is processing articles,
 *   When estimated daily Claude API spend reaches $25 (≈83% of $30/month cap),
 *   Then AI summary generation is paused; checkBudget returns capped=true.
 *   Daily counter resets at midnight UTC.
 */

import { describe, it, expect, vi, beforeEach, afterEach, type MockedFunction } from "vitest";
import { Pool, type QueryResult } from "pg";

// ---------------------------------------------------------------------------
// Public API surface — frozen by contract-lock.yaml
// ---------------------------------------------------------------------------
import {
  recordSpend,
  checkBudget,
  CostCapExceeded,
} from "@server/cost-monitor/index";

// ---------------------------------------------------------------------------
// Pg pool mock — replaces the external Postgres boundary.
// The cost-monitor module creates a pg.Pool and calls pool.query(). We replace
// the Pool constructor so the module never opens a real connection.
// ---------------------------------------------------------------------------

// Module-level variables for the mock: date -> { total_usd, articles_summarized }
const rows: Map<string, { date: string; total_usd: number; articles_summarized: number }> =
  new Map();

// The query implementation is extracted so it can be restored after vi.resetAllMocks()
// (called by the global afterEach in tests/setup.ts) clears the vi.fn() implementation.
async function queryImpl(text: string, values?: unknown[]): Promise<QueryResult> {
  const sql = text.replace(/\s+/g, " ").trim().toLowerCase();

  // INSERT / UPSERT into claude_spend_daily
  if (sql.includes("insert") && sql.includes("claude_spend_daily")) {
    const [date, usd, articles] = values as [string, number, number];
    const existing = rows.get(date);
    if (existing) {
      rows.set(date, {
        date,
        total_usd: existing.total_usd + usd,
        articles_summarized: existing.articles_summarized + articles,
      });
    } else {
      rows.set(date, { date, total_usd: usd, articles_summarized: articles });
    }
    return { rows: [], rowCount: 1, command: "INSERT", oid: 0, fields: [] };
  }

  // SELECT daily spend for a given date
  if (sql.includes("select") && sql.includes("claude_spend_daily")) {
    const [date] = values as [string];

    // Rolling 30-day SUM query
    if (sql.includes("sum") || sql.includes("where date")) {
      const row = rows.get(date);
      const dayUsd = row?.total_usd ?? 0;

      // Calculate rolling 30-day total from all stored rows
      const cutoffDate = new Date(date);
      cutoffDate.setDate(cutoffDate.getDate() - 30);
      let rolling30d = 0;
      for (const r of rows.values()) {
        if (new Date(r.date) >= cutoffDate && new Date(r.date) <= new Date(date)) {
          rolling30d += r.total_usd;
        }
      }

      return {
        rows: [{ total_usd: dayUsd, rolling_30d_usd: rolling30d, articles_summarized: row?.articles_summarized ?? 0 }],
        rowCount: 1,
        command: "SELECT",
        oid: 0,
        fields: [],
      };
    }

    // Simple per-day lookup
    const row = rows.get(date);
    if (!row) {
      return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
    }
    return { rows: [row], rowCount: 1, command: "SELECT", oid: 0, fields: [] };
  }

  // Default fallback — unknown query shape, return empty
  return { rows: [], rowCount: 0, command: "SELECT", oid: 0, fields: [] };
}

const mockQuery = vi.fn(queryImpl);

class MockPool {
  query = mockQuery;
  end = vi.fn(async () => undefined);
  connect = vi.fn(async () => ({ query: mockQuery, release: vi.fn() }));
}

vi.mock("pg", async (importOriginal) => {
  const actual = await importOriginal<typeof import("pg")>();

  return {
    ...actual,
    Pool: MockPool,
    default: { ...actual, Pool: MockPool },
  };
});

// ---------------------------------------------------------------------------
// Global beforeEach: restore mockQuery implementation after vi.resetAllMocks()
// (called by tests/setup.ts afterEach) clears it between test files.
// ---------------------------------------------------------------------------
beforeEach(() => {
  mockQuery.mockImplementation(queryImpl);
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** ISO date string for today in UTC, e.g. "2026-05-18" */
function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

/** ISO date string for N days before the given date. */
function daysAgo(date: string, n: number): string {
  const d = new Date(date);
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// AC-21 — Daily spend row is recorded and 30-day total triggers warning
// ---------------------------------------------------------------------------

describe("AC-21 — recordSpend writes to claude_spend_daily", () => {
  beforeEach(() => {
    rows.clear();
    mockQuery.mockClear();
  });

  it("writes a row with the correct date, usd amount, and article count", async () => {
    const date = todayUtc();

    await recordSpend(date, 0.12, 48);

    const stored = rows.get(date);
    expect(stored).toBeDefined();
    expect(stored!.date).toBe(date);
    expect(stored!.total_usd).toBeCloseTo(0.12, 5);
    expect(stored!.articles_summarized).toBe(48);
  });

  it("accumulates spend for the same date across multiple recordSpend calls", async () => {
    const date = todayUtc();

    await recordSpend(date, 0.10, 40);
    await recordSpend(date, 0.05, 20);

    const stored = rows.get(date);
    expect(stored!.total_usd).toBeCloseTo(0.15, 5);
    expect(stored!.articles_summarized).toBe(60);
  });

  it("stores separate rows for different dates", async () => {
    const today = todayUtc();
    const yesterday = daysAgo(today, 1);

    await recordSpend(today, 0.50, 200);
    await recordSpend(yesterday, 0.30, 120);

    expect(rows.get(today)!.total_usd).toBeCloseTo(0.50, 5);
    expect(rows.get(yesterday)!.total_usd).toBeCloseTo(0.30, 5);
  });

  it("issues a warning log when rolling 30-day total exceeds $30 (no hard block in V1)", async () => {
    const { costMonitorEvents } = await import("@server/cost-monitor/index");
    const warningHandler = vi.fn();
    costMonitorEvents.on("daily-cost-warning", warningHandler);
    const date = todayUtc();

    // Exceed $30 over 30 days
    await recordSpend(date, 31.00, 12400);

    // The module must emit a warning — not throw — per AC-21 V1 spec
    expect(warningHandler).toHaveBeenCalledWith(
      expect.objectContaining({ usd: expect.any(Number), threshold: expect.any(Number) })
    );
  });

  it("does NOT throw CostCapExceeded when 30-day total exceeds $30 (V1 — warn only)", async () => {
    const date = todayUtc();

    // Must resolve without throwing — V1 makes this a warning, not a hard stop
    await expect(recordSpend(date, 31.00, 12400)).resolves.not.toThrow();
  });

  it("recordSpend resolves to void", async () => {
    const result = await recordSpend(todayUtc(), 0.01, 4);
    expect(result).toBeUndefined();
  });

  it("accepts zero articles summarized (cost-only ingestion run)", async () => {
    const date = todayUtc();
    await expect(recordSpend(date, 0.001, 0)).resolves.toBeUndefined();
    expect(rows.get(date)!.articles_summarized).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Input validation — recordSpend rejects invalid inputs
// ---------------------------------------------------------------------------

describe("Input validation — recordSpend rejects invalid inputs", () => {
  it("throws when usd is negative", async () => {
    const date = todayUtc();
    await expect(recordSpend(date, -0.01, 10)).rejects.toThrow();
  });

  it("throws when usd is NaN", async () => {
    const date = todayUtc();
    await expect(recordSpend(date, NaN, 10)).rejects.toThrow();
  });

  it("throws when articlesSummarized is negative", async () => {
    const date = todayUtc();
    await expect(recordSpend(date, 10.00, -5)).rejects.toThrow();
  });

  it("throws when dateUtc is malformed (not ISO date string)", async () => {
    await expect(recordSpend("not-a-date", 10.00, 100)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// AC-COST — checkBudget enforces daily $25 cap; returns capped flag
// ---------------------------------------------------------------------------

describe("AC-COST — checkBudget returns { usd, capped } and enforces $25 daily cap", () => {
  beforeEach(() => {
    rows.clear();
    mockQuery.mockClear();
  });

  it("returns capped=false and correct usd when spend is below the $25 cap", async () => {
    const date = todayUtc();
    await recordSpend(date, 10.00, 4000);

    const result = await checkBudget(date);

    expect(result.capped).toBe(false);
    expect(result.usd).toBeCloseTo(10.00, 5);
  });

  it("returns capped=true when daily spend equals the $25 cap threshold", async () => {
    const date = todayUtc();
    await recordSpend(date, 25.00, 10000);

    const result = await checkBudget(date);

    expect(result.capped).toBe(true);
    expect(result.usd).toBeCloseTo(25.00, 5);
  });

  it("returns capped=true when daily spend exceeds $25", async () => {
    const date = todayUtc();
    await recordSpend(date, 26.50, 10600);

    const result = await checkBudget(date);

    expect(result.capped).toBe(true);
  });

  it("returns capped=false and usd=0 when no spend has been recorded for the date", async () => {
    const date = daysAgo(todayUtc(), 5); // a date with no recorded spend

    const result = await checkBudget(date);

    expect(result.capped).toBe(false);
    expect(result.usd).toBe(0);
  });

  it("accumulates intra-day spend correctly before cap comparison", async () => {
    const date = todayUtc();

    // Two partial batches — together they cross $25
    await recordSpend(date, 12.00, 4800);
    await recordSpend(date, 13.50, 5400);

    const result = await checkBudget(date);

    expect(result.usd).toBeCloseTo(25.50, 5);
    expect(result.capped).toBe(true);
  });

  it("returns correct result shape: { usd: number, capped: boolean }", async () => {
    const result = await checkBudget(todayUtc());

    expect(typeof result.usd).toBe("number");
    expect(typeof result.capped).toBe("boolean");
  });

  it("cap status is independent per date — yesterday capped does not affect today", async () => {
    const today = todayUtc();
    const yesterday = daysAgo(today, 1);

    // Yesterday exceeded cap
    await recordSpend(yesterday, 30.00, 12000);
    // Today has only a small amount
    await recordSpend(today, 5.00, 2000);

    const todayResult = await checkBudget(today);
    expect(todayResult.capped).toBe(false);
    expect(todayResult.usd).toBeCloseTo(5.00, 5);
  });
});

// ---------------------------------------------------------------------------
// AC-COST — Daily counter resets at midnight UTC
// ---------------------------------------------------------------------------

describe("AC-COST — daily counter resets at midnight UTC (new date = fresh budget)", () => {
  beforeEach(() => {
    rows.clear();
  });

  it("spend recorded on 2026-05-17 does not contribute to 2026-05-18 daily total", async () => {
    await recordSpend("2026-05-17", 24.00, 9600);
    await recordSpend("2026-05-18", 1.00, 400);

    const result = await checkBudget("2026-05-18");

    expect(result.usd).toBeCloseTo(1.00, 5);
    expect(result.capped).toBe(false);
  });

  it("daily cap is evaluated only on the current UTC date passed to checkBudget", async () => {
    // Simulate a day that crossed $25
    await recordSpend("2026-05-17", 25.00, 10000);

    // On the NEXT day, the cap should not be inherited
    const result = await checkBudget("2026-05-18");

    expect(result.capped).toBe(false);
    expect(result.usd).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// AC-21 — Rolling 30-day total accounting
// ---------------------------------------------------------------------------

describe("AC-21 — rolling 30-day total accounting", () => {
  beforeEach(() => {
    rows.clear();
  });

  it("checkBudget usd reflects only the current day, not the 30-day rolling sum", async () => {
    const today = todayUtc();

    // Spread $20 over past 29 days + $3 today
    for (let i = 1; i <= 29; i++) {
      await recordSpend(daysAgo(today, i), 0.69, 276); // ≈$20 total
    }
    await recordSpend(today, 3.00, 1200);

    const result = await checkBudget(today);

    // Daily usd should be just today's $3, not the whole 30-day sum
    expect(result.usd).toBeCloseTo(3.00, 5);
    expect(result.capped).toBe(false);
  });

  it("30-day total exceeding $30 triggers warn log but checkBudget still returns correct daily usd", async () => {
    const { costMonitorEvents } = await import("@server/cost-monitor/index");
    const warningHandler = vi.fn();
    costMonitorEvents.on("daily-cost-warning", warningHandler);
    const today = todayUtc();

    // $1 per day for 31 days = $31 rolling total
    for (let i = 0; i <= 30; i++) {
      await recordSpend(daysAgo(today, i), 1.00, 400);
    }

    const result = await checkBudget(today);

    // Daily usd is still just today's $1
    expect(result.usd).toBeCloseTo(1.00, 5);
    // The module MUST have emitted a warning about the 30-day threshold
    expect(warningHandler).toHaveBeenCalledWith(
      expect.objectContaining({ usd: expect.any(Number), threshold: expect.any(Number) })
    );
  });
});

// ---------------------------------------------------------------------------
// CostCapExceeded — error class contract
// ---------------------------------------------------------------------------

describe("CostCapExceeded — error class contract", () => {
  it("is constructible directly", () => {
    const err = new CostCapExceeded(25.00);

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(CostCapExceeded);
  });

  it("carries a descriptive message mentioning cost or cap", () => {
    const err = new CostCapExceeded(25.00);

    expect(err.message.toLowerCase()).toMatch(/cost|cap|budget|spend/);
  });

  it("has a name property equal to 'CostCapExceeded'", () => {
    const err = new CostCapExceeded(25.00);

    expect(err.name).toBe("CostCapExceeded");
  });

  it("exposes the usd amount that triggered the cap", () => {
    const err = new CostCapExceeded(26.50);

    expect(typeof err.usd).toBe("number");
    expect(err.usd).toBeCloseTo(26.50, 5);
  });
});

// ---------------------------------------------------------------------------
// AC-COST — daily-cost-warning and daily-cost-hard-stop events
// These events are emitted by the module's public event API. We verify they
// are emitted at the correct thresholds via EventEmitter or equivalent.
// ---------------------------------------------------------------------------

describe("AC-COST — cost events emitted at threshold boundaries", () => {
  beforeEach(() => {
    rows.clear();
  });

  it("emits daily-cost-warning event when spend reaches the warning threshold ($25)", async () => {
    // The module should export an event emitter or support an onEvent callback.
    // We use the EventEmitter pattern — if the module emits via Node EventEmitter
    // the test captures it. If the contract differs, this test will fail RED
    // (which is correct for G7B) and the implementation must satisfy it.
    const { costMonitorEvents } = await import("@server/cost-monitor/index");

    const warningHandler = vi.fn();
    costMonitorEvents.once("daily-cost-warning", warningHandler);

    const date = todayUtc();
    await recordSpend(date, 25.00, 10000);

    expect(warningHandler).toHaveBeenCalledWith(
      expect.objectContaining({ usd: expect.any(Number), threshold: expect.any(Number) })
    );
  });

  it("emits daily-cost-hard-stop event when spend crosses the hard-stop threshold", async () => {
    const { costMonitorEvents } = await import("@server/cost-monitor/index");

    const hardStopHandler = vi.fn();
    costMonitorEvents.once("daily-cost-hard-stop", hardStopHandler);

    const date = todayUtc();
    // AC-COST: hard stop is at $25 (83% of $30/month)
    await recordSpend(date, 25.01, 10004);

    expect(hardStopHandler).toHaveBeenCalledWith(
      expect.objectContaining({ usd: expect.any(Number) })
    );
  });
});

// ---------------------------------------------------------------------------
// Selector surface — cost.todayUsd, cost.rolling30dUsd, cost.capped
// These selectors are part of the frozen public API. They must return correct
// derived values based on persisted spend rows.
// ---------------------------------------------------------------------------

describe("Selectors — cost.todayUsd, cost.rolling30dUsd, cost.capped", () => {
  beforeEach(() => {
    rows.clear();
  });

  it("cost.todayUsd reflects the sum recorded for today's date", async () => {
    const { getSelectors } = await import("@server/cost-monitor/index");
    const date = todayUtc();

    await recordSpend(date, 4.50, 1800);
    await recordSpend(date, 2.25, 900);

    const selectors = await getSelectors(date);

    expect(selectors["cost.todayUsd"]).toBeCloseTo(6.75, 5);
  });

  it("cost.rolling30dUsd sums spend across the last 30 days", async () => {
    const { getSelectors } = await import("@server/cost-monitor/index");
    const today = todayUtc();

    await recordSpend(today, 1.00, 400);
    await recordSpend(daysAgo(today, 15), 1.00, 400);
    await recordSpend(daysAgo(today, 29), 1.00, 400);
    // Day 31 is outside the 30-day window
    await recordSpend(daysAgo(today, 31), 5.00, 2000);

    const selectors = await getSelectors(today);

    // Only the 3 in-window days should count: $3
    expect(selectors["cost.rolling30dUsd"]).toBeCloseTo(3.00, 5);
  });

  it("cost.capped is true when today's spend >= $25", async () => {
    const { getSelectors } = await import("@server/cost-monitor/index");
    const date = todayUtc();

    await recordSpend(date, 25.00, 10000);

    const selectors = await getSelectors(date);

    expect(selectors["cost.capped"]).toBe(true);
  });

  it("cost.capped is false when today's spend is below $25", async () => {
    const { getSelectors } = await import("@server/cost-monitor/index");
    const date = todayUtc();

    await recordSpend(date, 10.00, 4000);

    const selectors = await getSelectors(date);

    expect(selectors["cost.capped"]).toBe(false);
  });
});
