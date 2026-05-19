/**
 * Journey tests — auth-magic-link: end-to-end request → verify flow
 * Gate 7B — frozen seams, module-unit TDD.
 *
 * These journey tests walk the complete flow steps that the dispatcher
 * identified as touching the auth-magic-link module:
 *
 *   Flow: "magic-link-auth"
 *     Step 1 — user submits email → requestMagicLink called
 *     Step 2 — rate-limiter check passes → token issued, email sent
 *     Step 3 — user clicks link → verifyMagicLink called with token
 *     Step 4 — token consumed (single-use enforced) → session created
 *     Step 5 — second click on same link → TokenAlreadyUsedError
 *
 *   Flow: "magic-link-expired"
 *     Step 1 — user submits email → requestMagicLink called
 *     Step 2 — 15+ minutes elapse (fake timers)
 *     Step 3 — user clicks stale link → verifyMagicLink throws TokenExpiredError
 *
 *   Flow: "magic-link-rate-limited"
 *     Step 1 — user submits email when rate limit is exhausted
 *     Step 2 — requestMagicLink throws RateLimitedError
 *     Step 3 — no email sent, no token issued
 *
 * Coverage (AC IDs):
 *   AC-1, AC-2, AC-3, AC-6, FR-AUTH-1
 *
 * Mocking policy (G7B):
 *   - vi.mock("@server/lib/email")
 *   - vi.mock("@server/lib/rate-limiter")
 *   - vi.mock("@server/auth/session")
 *   - vi.mock("pg")
 *   - NO mock of the module under test.
 *
 * All tests MUST fail until the implementation exists — RED phase.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Public API — does not exist yet (RED phase) ───────────────────────────────
import {
  requestMagicLink,
  verifyMagicLink,
  issueToken,
} from "@server/auth/magic-link/index";

import {
  TokenExpiredError,
  TokenAlreadyUsedError,
  RateLimitedError,
} from "@server/auth/magic-link/errors";

// ── Frozen seam stubs ─────────────────────────────────────────────────────────

vi.mock("@server/lib/email", () => ({
  sendMagicLink: vi.fn().mockResolvedValue({
    messageId: "journey-msg-001",
    acceptedAt: new Date(),
    to: "user@example.com",
  }),
}));

vi.mock("@server/lib/rate-limiter", () => ({
  check: vi.fn().mockResolvedValue({ allowed: true, remaining: 4, resetAtMs: Date.now() + 3_600_000 }),
  record: vi.fn().mockResolvedValue(undefined),
  RateLimitExceeded: class RateLimitExceeded extends Error {
    constructor(message?: string) {
      super(message ?? "Rate limit exceeded");
      this.name = "RateLimitExceeded";
    }
  },
}));

vi.mock("@server/auth/session", () => ({
  createSession: vi.fn().mockResolvedValue({
    value: "journey-session-cookie",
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
  (Pool as unknown as { _mockQuery: typeof queryFn })._mockQuery = queryFn;
  return { Pool, default: { Pool } };
});

// ── Constants ─────────────────────────────────────────────────────────────────

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

// =============================================================================
// Journey: magic-link-auth — happy path (AC-1, AC-2, FR-AUTH-1 single-use)
// =============================================================================

describe("Journey: magic-link-auth — full request → verify → session cycle", () => {
  beforeEach(async () => {
    vi.useFakeTimers();

    // Reset seams to happy-path defaults
    const { sendMagicLink } = await import("@server/lib/email");
    const { check, record } = await import("@server/lib/rate-limiter");
    const { createSession } = await import("@server/auth/session");

    vi.mocked(sendMagicLink).mockResolvedValue({
      messageId: "journey-happy-msg",
      acceptedAt: new Date(),
      to: "user@example.com",
    });
    vi.mocked(check).mockResolvedValue({ allowed: true, remaining: 3, resetAtMs: Date.now() + 3_600_000 });
    vi.mocked(record).mockResolvedValue(undefined);
    vi.mocked(createSession).mockResolvedValue({
      value: "happy-path-session-cookie",
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      maxAge: 2592000,
    });
  });

  it("Step 1-2: requestMagicLink sends a magic link email when rate-limiter allows", async () => {
    // Arrange
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();
    const email = "journey-user@example.com";

    // Act — Step 1: user submits email on the sign-in page
    const requestResult = await requestMagicLink(email);

    // Assert — Step 2: email was dispatched and caller received sent:true
    expect(requestResult).toMatchObject({ sent: true });
    expect(sendMagicLink).toHaveBeenCalledOnce();
    expect(sendMagicLink).toHaveBeenCalledWith(
      email,
      expect.stringMatching(/^https?:\/\//)
    );
  });

  it("Step 3-4: verifyMagicLink on a valid token creates a session and returns cookie", async () => {
    // Arrange — issue a token as if requestMagicLink had stored it
    const userId = "journey-user-session";
    const { token } = issueToken(userId);

    // Act — Step 3: user clicks the magic link in their email
    const verifyResult = await verifyMagicLink(token);

    // Assert — Step 4: session was created and cookie is returned
    expect(verifyResult).toHaveProperty("sessionCookie");
    expect(verifyResult.sessionCookie).toMatchObject({
      httpOnly: true,
      secure: true,
    });
  });

  it("Step 5: second click on the same link throws TokenAlreadyUsedError (single-use enforcement)", async () => {
    // Arrange — simulate the first successful verify
    const userId = "journey-user-reuse";
    const { token } = issueToken(userId);
    await verifyMagicLink(token); // first click succeeds

    // Act + Assert — Step 5: user (or attacker) reuses the link
    await expect(verifyMagicLink(token)).rejects.toThrow(TokenAlreadyUsedError);
  });

  it("complete journey: request → verify → second-verify-blocked in one test body", async () => {
    // Arrange — use requestMagicLink to capture the token via mock interception
    const { sendMagicLink } = await import("@server/lib/email");
    let capturedToken: string | undefined;

    vi.mocked(sendMagicLink).mockImplementation(async (to: string, link: string) => {
      // Extract the token from the magic link URL (second positional argument)
      const match = link.match(/[?&]token=([^&]+)/);
      if (match) capturedToken = match[1];
      return { messageId: "journey-full-msg", acceptedAt: new Date(), to };
    });

    const email = "full-journey@example.com";

    // Step 1: request magic link
    const requestResult = await requestMagicLink(email);
    expect(requestResult).toMatchObject({ sent: true });

    // Step 2: verify that token was embedded in the email link
    expect(capturedToken).toBeDefined();
    if (!capturedToken) throw new Error("token not captured from email payload");

    // Step 3: user clicks link — verify succeeds and returns session cookie
    const verifyResult = await verifyMagicLink(capturedToken);
    expect(verifyResult).toHaveProperty("sessionCookie");

    // Step 4: replay attempt is blocked (FR-AUTH-1)
    await expect(verifyMagicLink(capturedToken)).rejects.toThrow(TokenAlreadyUsedError);
  });
});

// =============================================================================
// Journey: magic-link-expired — token expires before the user clicks (AC-3)
// =============================================================================

describe("Journey: magic-link-expired — token expires before user clicks link", () => {
  beforeEach(async () => {
    vi.useFakeTimers();

    const { check, record } = await import("@server/lib/rate-limiter");
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(check).mockResolvedValue({ allowed: true, remaining: 3, resetAtMs: Date.now() + 3_600_000 });
    vi.mocked(record).mockResolvedValue(undefined);
    vi.mocked(sendMagicLink).mockResolvedValue({
      messageId: "expired-msg",
      acceptedAt: new Date(),
      to: "expired@example.com",
    });
  });

  it("Step 1-2: requestMagicLink succeeds (email sent, token stored)", async () => {
    // Arrange
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();

    // Act — Step 1: user requests link
    const result = await requestMagicLink("expired@example.com");

    // Assert — Step 2: email was sent
    expect(result).toMatchObject({ sent: true });
    expect(sendMagicLink).toHaveBeenCalledOnce();
  });

  it("Step 3: verifyMagicLink throws TokenExpiredError after 15+ minutes (AC-3)", async () => {
    // Arrange — issue token, then let time pass
    const userId = "user-expired-journey";
    const { token } = issueToken(userId);

    // Advance clock past the 15-minute expiry window
    vi.setSystemTime(new Date(Date.now() + FIFTEEN_MINUTES_MS + 1_000));

    // Act + Assert — Step 3: user finally clicks the link but it is stale
    await expect(verifyMagicLink(token)).rejects.toThrow(TokenExpiredError);
  });

  it("no session is created when token is expired (createSession not called)", async () => {
    // Arrange
    const { createSession } = await import("@server/auth/session");
    vi.mocked(createSession).mockClear();

    const userId = "user-no-session-on-expiry";
    const { token } = issueToken(userId);
    vi.setSystemTime(new Date(Date.now() + FIFTEEN_MINUTES_MS + 1_000));

    // Act
    await verifyMagicLink(token).catch(() => undefined);

    // Assert
    expect(createSession).not.toHaveBeenCalled();
  });
});

// =============================================================================
// Journey: magic-link-rate-limited — rate limit exhausted before request (AC-6)
// =============================================================================

describe("Journey: magic-link-rate-limited — rate limit exhausted before link can be sent", () => {
  beforeEach(async () => {
    // Configure rate-limiter to deny
    const { check } = await import("@server/lib/rate-limiter");
    const { RateLimitExceeded } = await import("@server/lib/rate-limiter");
    vi.mocked(check).mockRejectedValue(new RateLimitExceeded("5/hr exceeded for user"));
  });

  it("Step 1: requestMagicLink throws RateLimitedError when limiter is exhausted (AC-6)", async () => {
    // Act + Assert — Step 1: user hits rate limit
    await expect(requestMagicLink("rate@example.com")).rejects.toThrow(RateLimitedError);
  });

  it("Step 2: no email is sent when rate-limited (sendMagicLink not called)", async () => {
    // Arrange
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();

    // Act
    await requestMagicLink("no-email@example.com").catch(() => undefined);

    // Assert — Step 2: email seam was never reached
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("Step 3: RateLimitedError includes retryAfterMs so the UI can show a countdown", async () => {
    // Arrange — the rate-limiter mock from beforeEach is configured to reject.
    // When it rejects, the error should carry a resetAtMs that maps to retryAfterMs.
    const resetAtMs = Date.now() + 60_000; // 60-second retry window

    // Act
    let thrown: unknown;
    try {
      await requestMagicLink("retry-ui@example.com");
    } catch (e) {
      thrown = e;
    }

    // Assert — Step 3: error carries the retry window and UI countdown contract
    expect(thrown).toBeInstanceOf(RateLimitedError);
    const err = thrown as RateLimitedError;
    expect(typeof err.retryAfterMs).toBe("number");
    // Verify that retryAfterMs aligns with the rate-limiter's resetAtMs (±100ms tolerance)
    // This pins the UI countdown contract: the error field must match the limiter's window
    const expectedRetryWindow = resetAtMs - Date.now();
    expect(err.retryAfterMs).toBeGreaterThanOrEqual(expectedRetryWindow - 100);
    expect(err.retryAfterMs).toBeLessThanOrEqual(expectedRetryWindow + 100);
  });
});
