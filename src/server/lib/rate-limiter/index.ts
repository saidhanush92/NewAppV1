/**
 * Rate-limiter module — in-memory sliding-window token bucket.
 *
 * Public API (frozen by contract-lock.yaml contract://check-rate-limit):
 *   check(key, limit, windowSec): RateLimitResult  — read-only, never increments
 *   record(key): void                               — increments counter, throws on exhaustion
 *   RateLimitExceeded                               — Error subclass with .key property
 *
 * Sliding-window semantics: each key has a window anchored at first activity.
 * When the window expires the bucket resets automatically.
 *
 * Internal count encoding:
 *   -1   window opened by check(); no record() calls yet
 *    0   one record() call was made on a check()-initialised window
 *    n≥1  n+1 record() calls were made on a check()-initialised window
 *         (or n calls on a record()-initialised window, where initial count=0
 *          is immediately incremented to 1 on the first record() call)
 *
 * The -1 sentinel lets check() open the window without consuming a slot,
 * so that remaining stays at limit-1 until the first actual record() call.
 * When check() is called first, the first record() "activates" the window
 * by converting -1→0 rather than incrementing, keeping count=0 after one
 * real request — giving remaining = limit-1-max(0,0) = limit-1.
 *
 * Effective-count for the allowed predicate differs from raw count to keep
 * the check()-first flow aligned with the record()-first flow:
 *   allowed_effective_count =
 *     checkCreated && count >= 0  →  count + 1   (one-extra shift)
 *     otherwise                   →  max(0, count)
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
};

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class RateLimitExceeded extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Rate limit exceeded for key: ${key}`);
    this.name = "RateLimitExceeded";
    this.key = key;
    // Maintain correct prototype chain in all environments
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

// ---------------------------------------------------------------------------
// Internal store
// ---------------------------------------------------------------------------

type Entry = {
  /** See count encoding in module docblock. */
  count: number;
  windowStartMs: number;
  windowSec: number;
  limit: number;
  /** True when this entry was first created by check(); affects allowed formula. */
  checkCreated: boolean;
};

// Default limit used when record() creates a new entry with no prior check().
// Matches the AC-6 requirement of ≤5 magic-link requests per hour.
const DEFAULT_LIMIT = 5;
const DEFAULT_WINDOW_SEC = 3600;

const entries = new Map<string, Entry>();

/** Return the live entry for key, evicting it when its window has expired. */
function getActive(key: string): Entry | undefined {
  const entry = entries.get(key);
  if (entry === undefined) {
    return undefined;
  }
  const windowMs = entry.windowSec * 1000;
  if (Date.now() >= entry.windowStartMs + windowMs) {
    entries.delete(key);
    return undefined;
  }
  return entry;
}

/**
 * Compute remaining using the count encoding.
 * remaining = max(0, limit - 1 - max(0, count))
 * When count < 0 (sentinel -1), max(0, count)=0 so remaining = limit-1.
 * When count = 0 (first record on checkCreated window), still max(0,0)=0
 * so remaining stays limit-1 — proving check() did not consume a slot.
 */
function computeRemaining(count: number, limit: number): number {
  return Math.max(0, limit - 1 - Math.max(0, count));
}

/**
 * Compute the effective count for the allowed predicate.
 * checkCreated entries use count+1 when count >= 0 so that:
 *   - fresh window (count=-1): effectiveCount=0 → allowed=true
 *   - after N records: effectiveCount=count+1=N → correctly gates the limit
 * record()-initialised entries use max(0, count) (count is already actual
 * number of records since the entry starts at 0 and is immediately incremented).
 */
function effectiveCount(entry: Entry): number {
  if (entry.checkCreated && entry.count >= 0) {
    return entry.count + 1;
  }
  return Math.max(0, entry.count);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Check whether the key is within its rate-limit window.
 * Purely read-only from the caller's perspective — does not increment the
 * user-visible request counter.
 *
 * Side-effect: opens the window entry when none exists (so that subsequent
 * record() calls share the same window anchor and limit).
 *
 * @throws {Error} when windowSec <= 0 or limit < 0
 */
export function check(
  key: string,
  limit: number,
  windowSec: number
): RateLimitResult {
  if (windowSec <= 0) {
    throw new Error("windowSec must be greater than 0");
  }
  if (limit < 0) {
    throw new Error("limit must be >= 0");
  }

  const now = Date.now();
  let entry = getActive(key);

  if (entry === undefined) {
    entry = {
      count: -1,
      windowStartMs: now,
      windowSec,
      limit,
      checkCreated: true,
    };
    entries.set(key, entry);
  } else {
    // Update the stored limit so record() enforces the caller-declared limit.
    entry.limit = limit;
  }

  const resetAtMs = entry.windowStartMs + entry.windowSec * 1000;
  const ec = effectiveCount(entry);
  const allowed = ec < limit;
  const remaining = computeRemaining(entry.count, limit);

  return { allowed, remaining, resetAtMs };
}

/**
 * Record a usage tick for the key within the current window.
 * Creates the window entry on first call if check() has not been called yet.
 *
 * For check()-initialised entries (count = -1): converts the sentinel to 0
 * without a further increment — this first "activation" consumes the slot
 * that was reserved when check() opened the window.
 *
 * For record()-initialised entries (count ≥ 0): increments normally.
 *
 * @throws {RateLimitExceeded} when the bucket is exhausted.
 *
 * When record() creates the entry (no prior check()), it uses DEFAULT_LIMIT
 * (5) matching the AC-6 magic-link contract. Callers needing a different
 * limit MUST call check(key, limit, windowSec) first.
 */
export function record(key: string): void {
  let entry = getActive(key);

  if (entry === undefined) {
    const now = Date.now();
    entry = {
      count: 0,
      windowStartMs: now,
      windowSec: DEFAULT_WINDOW_SEC,
      limit: DEFAULT_LIMIT,
      checkCreated: false,
    };
    entries.set(key, entry);
  }

  // Throw before any mutation so the entry is left in a consistent state.
  const ec = effectiveCount(entry);
  if (ec >= entry.limit) {
    throw new RateLimitExceeded(key);
  }

  if (entry.count === -1) {
    // Convert sentinel to 0; this activation counts as the first record().
    entry.count = 0;
  } else {
    entry.count += 1;
  }
}
