/**
 * Integration tests — auth-session module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-4 — Session persists 30 days via secure HTTP-only cookie
 *   AC-5 — Logout invalidates the session server-side
 *
 * Mocking policy (architecture.md §4.1 + dispatch mocking guidance):
 *   - NO mock of the module under test.
 *   - NO mock of the database — tests exercise the real Postgres session
 *     store (pg_trgm + pgcrypto extensions enabled in harness CI service).
 *   - Timers mocked with vi.useFakeTimers() only for TTL/expiry flows to
 *     avoid 30-day real-time waits.
 *   - DATABASE_URL must be set in the test environment (harness CI wires this).
 *
 * Contract: readSession returns null when no row found (including
 * post-invalidate); throws SessionExpiredError only when a row exists
 * with expiresAt <= now(). SessionNotFoundError belongs to
 * invalidateSession(unknownId) — it signals that no row matched the
 * given sessionId to delete, not a lookup failure.
 *
 * Test environment: vitest (node), no jsdom needed.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import { randomUUID } from "node:crypto";

// Public API surface — imported from the module's public index.
// These imports will fail until implementation exists: RED phase.
import {
  createSession,
  invalidateSession,
  readSession,
} from "@server/auth/session/index";

import {
  SessionExpiredError,
} from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB helpers — connect to the real Postgres used by the harness.
// The test helpers own schema bootstrap; the module under test owns the
// actual table shape (sessions, users). We seed only what is needed.
// ---------------------------------------------------------------------------

/**
 * Minimal db client used solely to seed test users and verify table state.
 * Uses the same DATABASE_URL the module under test connects to — no second
 * connection string, no isolation tricks that would defeat the integration.
 *
 * This import will resolve once the harness wires up the shared db helper
 * at Gate 7; until then it will throw at module load time, which keeps
 * the test in RED.
 */
import { getTestDb, teardownTestDb } from "../helpers/db";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** 30 days in seconds — the Max-Age prescribed by AC-4. */
const SESSION_MAX_AGE_SECONDS = 2592000;

/** 30 days in milliseconds for fake-timer manipulation. */
const SESSION_MAX_AGE_MS = SESSION_MAX_AGE_SECONDS * 1000;

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

/** A seeded user id reused across tests in the same describe block. */
let testUserId: string;

beforeAll(async () => {
  const db = getTestDb();
  // Insert a test user directly so auth-session can look it up.
  const result = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`integration-test-${Date.now()}@example.com`]
  );
  const row = result.rows[0];
  if (!row) throw new Error('expected row');
  testUserId = row.id;
});

afterAll(async () => {
  await teardownTestDb();
});

afterEach(async () => {
  // Clean up any sessions created during a test to prevent state leakage.
  const db = getTestDb();
  await db.query("DELETE FROM sessions WHERE user_id = $1", [testUserId]);
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// AC-4: Session persists 30 days via secure HTTP-only cookie
// ---------------------------------------------------------------------------

describe("AC-4 — createSession returns a 30-day session cookie with correct security attributes", () => {
  it("returns a SessionCookie whose maxAge equals 2592000 seconds (30 days)", async () => {
    // Arrange — testUserId seeded in beforeAll

    // Act
    const cookie = await createSession(testUserId);

    // Assert
    expect(cookie.maxAge).toBe(SESSION_MAX_AGE_SECONDS);
  });

  it("returns a SessionCookie with HttpOnly flag set to true", async () => {
    const cookie = await createSession(testUserId);

    expect(cookie.httpOnly).toBe(true);
  });

  it("returns a SessionCookie with Secure flag set to true", async () => {
    const cookie = await createSession(testUserId);

    expect(cookie.secure).toBe(true);
  });

  it("returns a SessionCookie with sameSite set to 'lax'", async () => {
    const cookie = await createSession(testUserId);

    expect(cookie.sameSite).toBe("lax");
  });

  it("stores the session in the database so readSession can retrieve it", async () => {
    // Arrange
    const cookie = await createSession(testUserId);

    // Act — readSession traverses the real DB
    const session = await readSession(cookie.value);

    // Assert — the session resolves to the correct user
    expect(session).not.toBeNull();
    if (!session) throw new Error('unreachable');
    expect(session.user).toMatchObject({ id: testUserId });
  });

  it("includes expiresAt approximately 30 days from now", async () => {
    // Arrange
    const before = Date.now();
    const cookie = await createSession(testUserId);
    const after = Date.now();

    // Act
    const session = await readSession(cookie.value);

    // Assert — expiresAt is within the expected 30-day window (±5s tolerance)
    expect(session).not.toBeNull();
    if (!session) throw new Error('unreachable');
    const expiresAt = new Date(session.expiresAt).getTime();
    expect(expiresAt).toBeGreaterThanOrEqual(before + SESSION_MAX_AGE_MS - 5_000);
    expect(expiresAt).toBeLessThanOrEqual(after + SESSION_MAX_AGE_MS + 5_000);
  });

  it("allows repeated readSession calls within the 30-day window (subsequent authenticated requests succeed without re-prompting)", async () => {
    // Arrange
    const cookie = await createSession(testUserId);

    // Act — two consecutive reads within the validity window
    const firstRead = await readSession(cookie.value);
    const secondRead = await readSession(cookie.value);

    // Assert — both reads resolve to the same session user
    expect(firstRead).not.toBeNull();
    expect(secondRead).not.toBeNull();
    if (!firstRead || !secondRead) throw new Error('unreachable');
    expect(firstRead.user).toMatchObject({
      id: secondRead.user.id,
    });
  });

  it("rejects readSession with SessionExpiredError when the session TTL has elapsed (fake-timer path)", async () => {
    // Arrange — create a fresh session, then advance the clock past 30 days
    const cookie = await createSession(testUserId);
    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + SESSION_MAX_AGE_MS + 1_000);

    // Act + Assert — expired session must be rejected
    await expect(readSession(cookie.value)).rejects.toThrow(SessionExpiredError);
  });

  // -------------------------------------------------------------------------
  // Fix 1a — DB-seeded expiry: row with expires_at in the past
  // -------------------------------------------------------------------------
  it("rejects readSession with SessionExpiredError when expires_at column is 1 second in the past (DB-seeded boundary)", async () => {
    // Arrange — bypass fake timers entirely; seed the expiry directly in Postgres
    const db = getTestDb();
    const sessionId = randomUUID();
    const cookieToken = randomUUID();

    await db.query(
      `INSERT INTO sessions (id, user_id, token, expires_at)
       VALUES ($1, $2, $3, NOW() - interval '1 second')`,
      [sessionId, testUserId, cookieToken]
    );

    // Act + Assert — readSession must detect the past-expiry row and throw
    await expect(readSession(cookieToken)).rejects.toThrow(SessionExpiredError);
  });

  // -------------------------------------------------------------------------
  // Fix 1b — DB-seeded expiry: row with expires_at 1 second in the future
  // -------------------------------------------------------------------------
  it("resolves readSession successfully when expires_at column is 1 second in the future (DB-seeded boundary)", async () => {
    // Arrange — seed a session row that is just barely still valid
    const db = getTestDb();
    const sessionId = randomUUID();
    const cookieToken = randomUUID();

    await db.query(
      `INSERT INTO sessions (id, user_id, token, expires_at)
       VALUES ($1, $2, $3, NOW() + interval '1 second')`,
      [sessionId, testUserId, cookieToken]
    );

    // Act
    const session = await readSession(cookieToken);

    // Assert — session row is present and belongs to the correct user
    expect(session).not.toBeNull();
    if (!session) throw new Error('unreachable');
    expect(session.user.id).toBe(testUserId);
  });
});

// ---------------------------------------------------------------------------
// AC-5: Logout invalidates the session server-side
// ---------------------------------------------------------------------------

describe("AC-5 — invalidateSession removes the session so subsequent reads fail", () => {
  it("invalidateSession causes readSession to return null for the invalidated cookie", async () => {
    // Arrange
    const cookie = await createSession(testUserId);
    const activeSession = await readSession(cookie.value);
    expect(activeSession).not.toBeNull();
    if (!activeSession) throw new Error('unreachable');
    const sessionId = activeSession.sessionId;

    // Act — simulate logout
    await invalidateSession(sessionId);

    // Assert — the old cookie value no longer resolves to a session.
    // Contract: row is deleted; readSession returns null (not SessionExpiredError).
    expect(await readSession(cookie.value)).toBeNull();
  });

  it("reusing the old cookie value after logout does not re-authenticate the user", async () => {
    // Arrange
    const cookie = await createSession(testUserId);
    const activeSession = await readSession(cookie.value);
    expect(activeSession).not.toBeNull();
    if (!activeSession) throw new Error('unreachable');
    const sessionId = activeSession.sessionId;

    // Act — logout
    await invalidateSession(sessionId);

    // Assert — old cookie returns null (row deleted; contract: null, not SessionExpiredError)
    expect(await readSession(cookie.value)).toBeNull();
  });

  it("invalidating one session does not affect a concurrently active second session for the same user", async () => {
    // Arrange — two independent sessions (e.g., two browser tabs)
    const cookieA = await createSession(testUserId);
    const cookieB = await createSession(testUserId);
    const sessionA = await readSession(cookieA.value);
    const sessionB = await readSession(cookieB.value);
    expect(sessionA).not.toBeNull();
    expect(sessionB).not.toBeNull();
    if (!sessionA || !sessionB) throw new Error('unreachable');
    const sessionIdA = sessionA.sessionId;
    const sessionIdB = sessionB.sessionId;

    // Act — invalidate only session A
    await invalidateSession(sessionIdA);

    // Assert — session B remains valid (per-device logout, not global logout)
    const stillValid = await readSession(cookieB.value);
    expect(stillValid).not.toBeNull();
    if (!stillValid) throw new Error('unreachable');
    expect(stillValid.user.id).toBe(testUserId);

    // Cleanup
    await invalidateSession(sessionIdB);
  });

  it("readSession returns null for a cookie that was never created (unknown UUID-shaped value)", async () => {
    // Arrange — a well-formed but non-existent cookie string
    const fakeCookieValue = "00000000-0000-0000-0000-000000000000.nonexistent";

    // Act + Assert — must return null (no row found; contract: null not an error)
    expect(await readSession(fakeCookieValue)).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Fix 2a — malformed cookie: empty string
  // -------------------------------------------------------------------------
  it("readSession returns null for an empty string cookie (never throws)", async () => {
    // Arrange — empty string is structurally invalid; no DB row will match

    // Act + Assert — must resolve to null, not throw any exception
    expect(await readSession("")).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Fix 2b — malformed cookie: arbitrary garbage string
  // -------------------------------------------------------------------------
  it("readSession returns null for a structurally garbage cookie string (never throws)", async () => {
    // Arrange — plain alphanumeric garbage that is not UUID-shaped
    const garbageCookie = "not-a-valid-cookie-at-all";

    // Act + Assert — must resolve to null, not an unhandled parse exception
    expect(await readSession(garbageCookie)).toBeNull();
  });

  it("calling invalidateSession twice on the same sessionId does not throw (idempotent)", async () => {
    // Arrange
    const cookie = await createSession(testUserId);
    const activeSession = await readSession(cookie.value);
    expect(activeSession).not.toBeNull();
    if (!activeSession) throw new Error('unreachable');
    const sessionId = activeSession.sessionId;

    // Act — first invalidation (the real logout)
    await invalidateSession(sessionId);

    // Assert — second invalidation must not throw (race-condition safety)
    await expect(invalidateSession(sessionId)).resolves.not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// AC-4 + AC-5 joint flow — full vertical slice through the session seam
// ---------------------------------------------------------------------------

describe("AC-4 + AC-5 — full authenticated session lifecycle (reference vertical slice)", () => {
  it("completes create → authenticate → logout → reject cycle with correct cookie attributes throughout", async () => {
    // Step 1: post-magic-link verification creates a session (AC-4)
    const cookie = await createSession(testUserId);

    // Step 2: assert all four security attributes required by AC-4
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.secure).toBe(true);
    expect(cookie.sameSite).toBe("lax");
    expect(cookie.maxAge).toBe(SESSION_MAX_AGE_SECONDS);

    // Step 3: authenticated request within the 30-day window succeeds (AC-4)
    const activeSession = await readSession(cookie.value);
    expect(activeSession).not.toBeNull();
    if (!activeSession) throw new Error('unreachable');
    expect(activeSession.user.id).toBe(testUserId);

    // Step 4: user clicks "Log out" in Settings — session invalidated server-side (AC-5)
    const sessionId = activeSession.sessionId;
    await invalidateSession(sessionId);

    // Step 5: subsequent request with the old cookie returns null (contract: row deleted)
    expect(await readSession(cookie.value)).toBeNull();
  });
});
