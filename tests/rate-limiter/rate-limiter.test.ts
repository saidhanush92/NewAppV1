/**
 * Unit tests for the rate-limiter module.
 *
 * Phase: G7B — frozen seams, module-unit TDD.
 * ACs covered: AC-6, AC-ANALYTICS-1.
 *
 * The module has no external integration_points declared, so no mocks are
 * needed for in-memory mode. Postgres-backed counter tests use vi fake timers
 * only for window expiry — no real DB connection is required for unit tests
 * (integration against Postgres belongs in the integration test file).
 *
 * All tests MUST fail until src/server/lib/rate-limiter/index.ts exports
 * the real implementation — the file currently contains only `export {}`.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

// ---- Public API surface (frozen by contract-lock.yaml contract://check-rate-limit) ----
// These imports define the exact symbols under test. If the barrel re-exports
// them under a different path the test will still fail RED until that path is
// real, which is the desired behaviour.
import {
  check,
  record,
  RateLimitExceeded,
} from "@server/lib/rate-limiter/index";

// ---------------------------------------------------------------------------
// Type assertion helpers
// ---------------------------------------------------------------------------

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
};

// ---------------------------------------------------------------------------
// AC-6 — Magic-link rate limit (≤5/hour/email)
// ---------------------------------------------------------------------------

describe("AC-6 — Magic-link rate limit: ≤5 requests per hour per email key", () => {
  beforeEach(() => {
    // Each test gets a fresh window via a unique key prefix so in-memory state
    // does not bleed between tests.
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows the first request under the limit and returns remaining count", () => {
    const key = `email:ac6-first-${Math.random().toString(36).slice(2)}`;

    const result: RateLimitResult = check(key, 5, 3600);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
    expect(result.resetAtMs).toBeGreaterThanOrEqual(Date.now());
  });

  it("allows exactly 5 requests and reports remaining = 0 on the 5th", () => {
    const key = `email:ac6-fifth-${Math.random().toString(36).slice(2)}`;

    for (let i = 0; i < 4; i++) {
      record(key);
    }

    const result: RateLimitResult = check(key, 5, 3600);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(0);
    expect(result.resetAtMs).toBeGreaterThanOrEqual(Date.now());
  });

  it("allows exactly 1 request with limit=1, then denies the second", () => {
    const key = `email:ac6-limit1-${Math.random().toString(36).slice(2)}`;

    // First request with limit=1 should be allowed
    const firstResult = check(key, 1, 3600);
    expect(firstResult.allowed).toBe(true);
    expect(firstResult.remaining).toBe(0);

    // Record the first request
    record(key);

    // Second request with limit=1 should be denied
    const secondResult = check(key, 1, 3600);
    expect(secondResult.allowed).toBe(false);
    expect(secondResult.remaining).toBe(0);
  });

  it("denies the 6th request within the same window", () => {
    const key = `email:ac6-sixth-${Math.random().toString(36).slice(2)}`;

    // Fill the bucket: 5 successful records
    for (let i = 0; i < 5; i++) {
      record(key);
    }

    const result: RateLimitResult = check(key, 5, 3600);

    expect(result.allowed).toBe(false);
  });

  it("reports remaining = 0 when the bucket is exhausted", () => {
    const key = `email:ac6-remaining-${Math.random().toString(36).slice(2)}`;

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    const result: RateLimitResult = check(key, 5, 3600);

    expect(result.remaining).toBe(0);
  });

  it("includes a future resetAtMs timestamp when limit is exceeded", () => {
    const key = `email:ac6-reset-${Math.random().toString(36).slice(2)}`;
    const beforeMs = Date.now();

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    const result: RateLimitResult = check(key, 5, 3600);

    expect(result.resetAtMs).toBeGreaterThan(beforeMs);
  });

  it("resets the counter after the window expires", () => {
    vi.useFakeTimers();
    const key = `email:ac6-window-reset-${Math.random().toString(36).slice(2)}`;
    const WINDOW_SEC = 3600;

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    // Exhaust bucket: 6th check should be denied
    const before = check(key, 5, WINDOW_SEC);
    expect(before.allowed).toBe(false);

    // Advance clock past the window boundary
    vi.advanceTimersByTime((WINDOW_SEC + 1) * 1000);

    const after = check(key, 5, WINDOW_SEC);
    expect(after.allowed).toBe(true);
    expect(after.remaining).toBe(4);
  });

  it("throws RateLimitExceeded when record() is called on an exhausted key", () => {
    const key = `email:ac6-throw-${Math.random().toString(36).slice(2)}`;

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    expect(() => record(key)).toThrow(RateLimitExceeded);
  });

  it("RateLimitExceeded is an Error subclass with the throttled key attached", () => {
    const key = `email:ac6-error-shape-${Math.random().toString(36).slice(2)}`;

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    let caught: unknown;
    try {
      record(key);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(caught).toBeInstanceOf(RateLimitExceeded);
    expect((caught as RateLimitExceeded).key).toBe(key);
  });

  it("isolates counters across different email keys", () => {
    const keyA = `email:ac6-iso-a-${Math.random().toString(36).slice(2)}`;
    const keyB = `email:ac6-iso-b-${Math.random().toString(36).slice(2)}`;

    // Exhaust keyA
    for (let i = 0; i < 5; i++) {
      record(keyA);
    }

    // keyB counter is independent — first check must be allowed
    const result = check(keyB, 5, 3600);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
  });

  it("check() does NOT increment the counter (is read-only)", () => {
    const key = `email:ac6-readonly-${Math.random().toString(36).slice(2)}`;

    // Call check() 10 times without record()
    for (let i = 0; i < 10; i++) {
      check(key, 5, 3600);
    }

    // The first record() call should still leave remaining = 4
    expect(record(key)).toBeUndefined();
    const result = check(key, 5, 3600);
    expect(result.remaining).toBe(4);
    expect(result.allowed).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// AC-6 — Silent success contract (no 429, no enumeration leak)
// The rate-limiter module owns enforcement; callers are responsible for
// mapping RateLimitResult.allowed=false to a silent 200. These tests verify
// that the module never throws for a check() call and that the result shape
// carries enough info to implement silent success upstream.
// ---------------------------------------------------------------------------

describe("AC-6 — check() never throws; caller decides response shape", () => {
  it("returns a well-typed RateLimitResult for an allowed request", () => {
    const key = `email:ac6-shape-ok-${Math.random().toString(36).slice(2)}`;

    const result = check(key, 5, 3600);

    expect(typeof result.allowed).toBe("boolean");
    expect(typeof result.remaining).toBe("number");
    expect(typeof result.resetAtMs).toBe("number");
    expect(result.resetAtMs).toBeGreaterThanOrEqual(Date.now());
  });

  it("returns a well-typed RateLimitResult even when the limit is exceeded", () => {
    const key = `email:ac6-shape-deny-${Math.random().toString(36).slice(2)}`;

    for (let i = 0; i < 5; i++) {
      record(key);
    }

    // Must not throw — caller silently returns 200
    let result: RateLimitResult | undefined;
    expect(() => {
      result = check(key, 5, 3600);
    }).not.toThrow();

    expect(result).toBeDefined();
    expect(result!.allowed).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// AC-ANALYTICS-1 — Rate-limiter enforcement for per-user event ingestion
//
// AC-ANALYTICS-1 describes rage-dismiss event logging from the frontend via
// POST /api/events. The rate-limiter module's role is to enforce a per-user
// sliding-window limit on event ingestion so that rage-dismiss floods are
// throttled without surfacing a 429 to the UI.
//
// The contract (contract://check-rate-limit) is consumed by feed-api.
// These unit tests verify the rate-limiter public API covers the analytics
// path: arbitrary key prefixes, configurable limit+window combinations, and
// correct remaining counts at boundaries.
// ---------------------------------------------------------------------------

describe("AC-ANALYTICS-1 — per-user event ingestion rate limiting", () => {
  it("allows event ingestion within a short burst window", () => {
    const key = `events:user-123:${Math.random().toString(36).slice(2)}`;
    const LIMIT = 50;
    const WINDOW_SEC = 60; // 50 events per minute

    const result = check(key, LIMIT, WINDOW_SEC);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(LIMIT - 1);
    expect(result.resetAtMs).toBeGreaterThanOrEqual(Date.now());
  });

  it("rejects further events once the burst limit is exhausted", () => {
    const key = `events:user-456:${Math.random().toString(36).slice(2)}`;
    const LIMIT = 10;
    const WINDOW_SEC = 60;

    check(key, LIMIT, WINDOW_SEC);

    for (let i = 0; i < LIMIT; i++) {
      record(key);
    }

    const result = check(key, LIMIT, WINDOW_SEC);

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("allows a new burst once the event window expires", () => {
    vi.useFakeTimers();
    const key = `events:user-789:${Math.random().toString(36).slice(2)}`;
    const LIMIT = 10;
    const WINDOW_SEC = 60;

    check(key, LIMIT, WINDOW_SEC);

    for (let i = 0; i < LIMIT; i++) {
      record(key);
    }

    vi.advanceTimersByTime((WINDOW_SEC + 1) * 1000);

    const result = check(key, LIMIT, WINDOW_SEC);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(LIMIT - 1);
  });

  it("tracks distinct users independently for analytics events", () => {
    const userA = `events:user-a:${Math.random().toString(36).slice(2)}`;
    const userB = `events:user-b:${Math.random().toString(36).slice(2)}`;
    const LIMIT = 5;

    for (let i = 0; i < LIMIT; i++) {
      record(userA);
    }

    const resultA = check(userA, LIMIT, 60);
    const resultB = check(userB, LIMIT, 60);

    expect(resultA.allowed).toBe(false);
    expect(resultB.allowed).toBe(true);
    expect(resultB.remaining).toBe(LIMIT - 1);
  });

  it("supports arbitrary windowSec values for different analytics rate policies", () => {
    const key = `events:policy-test:${Math.random().toString(36).slice(2)}`;
    // 100 events per 5 minutes — analytics ingestion policy
    const result = check(key, 100, 300);

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(99);
    expect(result.resetAtMs).toBeGreaterThan(Date.now());
  });

  it("record() increments counter and reduces remaining by 1 for event keys", () => {
    const key = `events:counter-incr:${Math.random().toString(36).slice(2)}`;
    const LIMIT = 10;

    record(key);
    record(key);
    record(key);

    const result = check(key, LIMIT, 60);

    expect(result.remaining).toBe(LIMIT - 1 - 3);
  });
});

// ---------------------------------------------------------------------------
// RateLimitExceeded error class — shape contract
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Input validation — negative windowSec and negative limit must throw
// ---------------------------------------------------------------------------

describe("Input validation — window and limit bounds", () => {
  it("throws when windowSec <= 0", () => {
    const key = `test:invalid-window-${Math.random().toString(36).slice(2)}`;

    expect(() => check(key, 5, 0)).toThrow();
  });

  it("throws when limit is negative", () => {
    const key = `test:invalid-limit-${Math.random().toString(36).slice(2)}`;

    expect(() => check(key, -1, 60)).toThrow();
  });
});

// ---------------------------------------------------------------------------
// RateLimitExceeded error class — shape contract
// ---------------------------------------------------------------------------

describe("RateLimitExceeded — error class contract", () => {
  it("is constructible directly with a key argument", () => {
    const err = new RateLimitExceeded("test:key");

    expect(err).toBeInstanceOf(RateLimitExceeded);
    expect(err).toBeInstanceOf(Error);
    expect(err.key).toBe("test:key");
  });

  it("carries a descriptive message mentioning rate limit", () => {
    const err = new RateLimitExceeded("test:key");

    expect(err.message.toLowerCase()).toMatch(/rate.?limit/);
  });

  it("has a name property equal to 'RateLimitExceeded'", () => {
    const err = new RateLimitExceeded("test:key");

    expect(err.name).toBe("RateLimitExceeded");
  });
});
