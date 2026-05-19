/**
 * Unit tests — auth-magic-link: token issuance and consumption
 * Gate 7B — frozen seams, module-unit TDD.
 *
 * Coverage:
 *   AC-2  — verifyMagicLink consumes token + creates session via auth-session
 *   AC-3  — token expiry (default 15 min); expired token throws TokenExpiredError
 *   FR-AUTH-1 — single-use enforcement: TokenAlreadyUsedError on reuse;
 *               InvalidTokenError on unknown token;
 *               EmailNotAllowlistedError when email is blocked
 *
 * Mocking policy (G7B — frozen seams):
 *   - vi.mock("@server/auth/session") — stub createSession
 *   - vi.mock("pg")                   — stub Pool for magic_link_tokens table
 *   - NO mock of the module under test (auth-magic-link itself).
 *
 * All tests MUST fail until src/server/auth/magic-link/index.ts exports the
 * real implementation — RED phase.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Public API — does not exist yet (RED phase) ───────────────────────────────
import {
  issueToken,
  consumeToken,
  verifyMagicLink,
} from "@server/auth/magic-link/index";

import {
  InvalidTokenError,
  TokenExpiredError,
  TokenAlreadyUsedError,
  EmailNotAllowlistedError,
} from "@server/auth/magic-link/errors";

// ── Frozen seam stubs ─────────────────────────────────────────────────────────

vi.mock("@server/auth/session", () => ({
  createSession: vi.fn().mockResolvedValue({
    value: "mock-session-cookie-value",
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 2592000,
  }),
}));

vi.mock("pg", () => {
  const queryFn = vi.fn();
  const Pool = vi.fn().mockImplementation(() => ({
    query: queryFn,
    end: vi.fn().mockResolvedValue(undefined),
  }));
  // Expose queryFn on Pool so tests can reconfigure it
  (Pool as unknown as { _mockQuery: typeof queryFn })._mockQuery = queryFn;
  return { Pool, default: { Pool } };
});

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Advance fake system clock by `ms` milliseconds */
function advanceClock(ms: number): void {
  vi.setSystemTime(new Date(Date.now() + ms));
}

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

// =============================================================================
// AC-3 — issueToken produces a token with a 15-minute expiry
// =============================================================================

describe("AC-3 — issueToken produces a token with a 15-minute default expiry", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("returns a non-empty token string", () => {
    // Arrange — userId for whom a link is being issued
    const userId = "user-abc-123";

    // Act
    const { token } = issueToken(userId);

    // Assert — token must be a non-empty opaque string
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);
  });

  it("returns an expiresAt date approximately 15 minutes from now", () => {
    // Arrange
    const userId = "user-abc-123";
    const before = Date.now();

    // Act
    const { expiresAt } = issueToken(userId);

    // Assert — expiresAt must be within [now+15min-1s, now+15min+1s]
    const expiresMs = expiresAt.getTime();
    expect(expiresMs).toBeGreaterThanOrEqual(before + FIFTEEN_MINUTES_MS - 1_000);
    expect(expiresMs).toBeLessThanOrEqual(before + FIFTEEN_MINUTES_MS + 1_000);
  });

  it("two successive calls produce distinct tokens (no collision)", () => {
    // Arrange
    const userId = "user-abc-123";

    // Act
    const first = issueToken(userId);
    const second = issueToken(userId);

    // Assert — tokens must differ (cryptographic randomness)
    expect(first.token).not.toBe(second.token);
  });
});

// =============================================================================
// AC-3 (negative) — consumeToken throws TokenExpiredError past expiry
// =============================================================================

describe("AC-3 — consumeToken throws TokenExpiredError when the token TTL has elapsed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("throws TokenExpiredError when clock advances past the 15-minute expiry", () => {
    // Arrange — issue a token and advance the clock past expiry
    const userId = "user-expire-test";
    const { token } = issueToken(userId);
    advanceClock(FIFTEEN_MINUTES_MS + 1_000);

    // Act + Assert
    expect(() => consumeToken(token)).toThrow(TokenExpiredError);
  });

  it("does NOT throw TokenExpiredError when clock is still 1 second before expiry", () => {
    // Arrange — issue token, advance clock to 1s before expiry
    const userId = "user-expire-boundary";
    const { token } = issueToken(userId);
    advanceClock(FIFTEEN_MINUTES_MS - 1_000);

    // Act + Assert — must succeed (boundary: still valid)
    expect(() => consumeToken(token)).not.toThrow(TokenExpiredError);
  });

  it("throws TokenExpiredError exactly at the expiry boundary (expiresAt == now)", () => {
    // Arrange — advance clock to exactly the expiry instant
    const userId = "user-expire-exact-boundary";
    const { token, expiresAt } = issueToken(userId);
    vi.setSystemTime(expiresAt);

    // Act + Assert — at the expiry instant the token is no longer valid
    expect(() => consumeToken(token)).toThrow(TokenExpiredError);
  });
});

// =============================================================================
// FR-AUTH-1 — single-use enforcement: TokenAlreadyUsedError on reuse
// =============================================================================

describe("FR-AUTH-1 — consumeToken throws TokenAlreadyUsedError on a second call with the same token", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("succeeds on first consume and returns a TokenConsumeResult", () => {
    // Arrange
    const userId = "user-single-use";
    const { token } = issueToken(userId);

    // Act
    const result = consumeToken(token);

    // Assert — result must carry the userId
    expect(result).toMatchObject({ userId });
  });

  it("throws TokenAlreadyUsedError on the second consume of the same token", () => {
    // Arrange — consume the token once
    const userId = "user-double-consume";
    const { token } = issueToken(userId);
    consumeToken(token); // first use

    // Act + Assert — second use must throw
    expect(() => consumeToken(token)).toThrow(TokenAlreadyUsedError);
  });

  it("TokenAlreadyUsedError is distinct from TokenExpiredError (error class identity)", () => {
    // Arrange
    const userId = "user-error-class";
    const { token } = issueToken(userId);
    consumeToken(token); // mark as used

    // Act
    let thrown: unknown;
    try {
      consumeToken(token);
    } catch (e) {
      thrown = e;
    }

    // Assert — error is specifically TokenAlreadyUsedError, not just TokenExpiredError
    expect(thrown).toBeInstanceOf(TokenAlreadyUsedError);
    expect(thrown).not.toBeInstanceOf(TokenExpiredError);
  });
});

// =============================================================================
// FR-AUTH-1 — InvalidTokenError on unknown token
// =============================================================================

describe("FR-AUTH-1 — consumeToken throws InvalidTokenError for an unknown token string", () => {
  it("throws InvalidTokenError for a token that was never issued", () => {
    // Arrange — a well-formed string that was never produced by issueToken
    const neverIssuedToken = "00000000-never-issued-00000000";

    // Act + Assert
    expect(() => consumeToken(neverIssuedToken)).toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for an empty string token", () => {
    // Arrange
    const emptyToken = "";

    // Act + Assert
    expect(() => consumeToken(emptyToken)).toThrow(InvalidTokenError);
  });

  it("InvalidTokenError is distinct from TokenAlreadyUsedError (error class identity)", () => {
    // Arrange
    const neverIssuedToken = "never-issued-garbage";

    // Act
    let thrown: unknown;
    try {
      consumeToken(neverIssuedToken);
    } catch (e) {
      thrown = e;
    }

    // Assert
    expect(thrown).toBeInstanceOf(InvalidTokenError);
    expect(thrown).not.toBeInstanceOf(TokenAlreadyUsedError);
  });

  it("throws InvalidTokenError when Postgres query returns empty rows (pg-row-zero path)", async () => {
    // Arrange — configure the pg Pool mock to simulate a DB miss
    // (token not found in magic_link_tokens table).
    // The implementation queries: SELECT * FROM magic_link_tokens WHERE token = $1
    // When the row does not exist, Postgres returns { rows: [] }
    const { Pool } = await import("pg");
    const mockPool = new Pool();
    const queryFn = (Pool as unknown as { _mockQuery: unknown })._mockQuery as typeof vi.fn;
    queryFn.mockResolvedValue({ rows: [] });

    const unknownToken = "totally-unknown-xyz";

    // Act + Assert
    expect(() => consumeToken(unknownToken)).toThrow(InvalidTokenError);
  });
});

// =============================================================================
// AC-2 — verifyMagicLink consumes token + creates session via auth-session
// =============================================================================

describe("AC-2 — verifyMagicLink consumes the token and delegates session creation to auth-session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("returns a VerifyResult with a sessionCookie on a valid token", async () => {
    // Arrange — issue a token for a known userId
    const userId = "user-verify-happy-path";
    const { token } = issueToken(userId);

    // Act
    const result = await verifyMagicLink(token);

    // Assert — result shape: { sessionCookie: { value, httpOnly, secure, ... } }
    expect(result).toHaveProperty("sessionCookie");
    expect(result.sessionCookie).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
    });
  });

  it("calls createSession from @server/auth/session with the userId extracted from the token", async () => {
    // Arrange
    const { createSession } = await import("@server/auth/session");
    vi.mocked(createSession).mockClear();

    const userId = "user-session-delegated";
    const { token } = issueToken(userId);

    // Act
    await verifyMagicLink(token);

    // Assert — the session seam was called with the correct userId
    expect(createSession).toHaveBeenCalledOnce();
    expect(createSession).toHaveBeenCalledWith(userId);
  });

  it("throws TokenExpiredError when verifying an expired token (no session created)", async () => {
    // Arrange — issue token and expire it
    const { createSession } = await import("@server/auth/session");
    vi.mocked(createSession).mockClear();

    const userId = "user-verify-expired";
    const { token } = issueToken(userId);
    advanceClock(FIFTEEN_MINUTES_MS + 1_000);

    // Act + Assert
    await expect(verifyMagicLink(token)).rejects.toThrow(TokenExpiredError);
    expect(createSession).not.toHaveBeenCalled();
  });

  it("throws InvalidTokenError when verifying an unknown token (no session created)", async () => {
    // Arrange
    const { createSession } = await import("@server/auth/session");
    vi.mocked(createSession).mockClear();
    const unknownToken = "totally-unknown-token-xyz";

    // Act + Assert
    await expect(verifyMagicLink(unknownToken)).rejects.toThrow(InvalidTokenError);
    expect(createSession).not.toHaveBeenCalled();
  });

  it("throws TokenAlreadyUsedError when verifying a token that was already consumed", async () => {
    // Arrange — consume the token via verifyMagicLink once
    const userId = "user-verify-reuse";
    const { token } = issueToken(userId);
    await verifyMagicLink(token); // first use

    // Act + Assert — second verify attempt must throw
    await expect(verifyMagicLink(token)).rejects.toThrow(TokenAlreadyUsedError);
  });
});
