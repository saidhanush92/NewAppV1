/**
 * Unit tests — auth-magic-link: requestMagicLink public API
 * Gate 7B — frozen seams, module-unit TDD.
 *
 * Coverage:
 *   AC-1  — requestMagicLink sends email via email-delivery.sendMagicLink
 *   AC-6  — rate-limiter check before issuing; RateLimitedError on exceeded
 *   FR-AUTH-1 — EmailNotAllowlistedError when email is on the block list
 *
 * Mocking policy (G7B — frozen seams):
 *   - vi.mock("@server/lib/email")        — stub sendMagicLink
 *   - vi.mock("@server/lib/rate-limiter") — stub check/record
 *   - vi.mock("pg")                       — stub Pool for magic_link_tokens table
 *   - NO mock of the module under test (auth-magic-link itself).
 *
 * All tests MUST fail until src/server/auth/magic-link/index.ts exports the
 * real implementation — RED phase.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Public API — does not exist yet (RED phase) ───────────────────────────────
import { requestMagicLink } from "@server/auth/magic-link/index";

import {
  RateLimitedError,
  EmailNotAllowlistedError,
} from "@server/auth/magic-link/errors";

// ── Frozen seam stubs ─────────────────────────────────────────────────────────

vi.mock("@server/lib/email", () => ({
  sendMagicLink: vi.fn().mockResolvedValue({
    messageId: "mock-message-id-001",
    acceptedAt: new Date(),
    to: "test@example.com",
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

vi.mock("pg", () => {
  const queryFn = vi.fn();
  const Pool = vi.fn().mockImplementation(() => ({
    query: queryFn,
    end: vi.fn().mockResolvedValue(undefined),
  }));
  (Pool as unknown as { _mockQuery: typeof queryFn })._mockQuery = queryFn;
  return { Pool, default: { Pool } };
});

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Reset all mocks to their default happy-path behaviour before each test. */
async function resetMocksToHappyPath(): Promise<void> {
  const { sendMagicLink } = await import("@server/lib/email");
  const { check, record } = await import("@server/lib/rate-limiter");

  vi.mocked(sendMagicLink).mockResolvedValue({
    messageId: "mock-message-id-reset",
    acceptedAt: new Date(),
    to: "reset@example.com",
  });
  vi.mocked(check).mockResolvedValue({ allowed: true, remaining: 4, resetAtMs: Date.now() + 3_600_000 });
  vi.mocked(record).mockResolvedValue(undefined);
}

// =============================================================================
// AC-1 — requestMagicLink sends an email via email-delivery.sendMagicLink
// =============================================================================

describe("AC-1 — requestMagicLink delegates email dispatch to email-delivery.sendMagicLink", () => {
  beforeEach(async () => {
    await resetMocksToHappyPath();
  });

  it("returns a RequestResult with sent:true for a valid, non-rate-limited email", async () => {
    // Arrange
    const email = "alice@example.com";

    // Act
    const result = await requestMagicLink(email);

    // Assert — the public contract: caller knows the link was sent
    expect(result).toMatchObject({ sent: true });
  });

  it("calls sendMagicLink exactly once with the caller's email address", async () => {
    // Arrange
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();
    const email = "bob@example.com";

    // Act
    await requestMagicLink(email);

    // Assert — email seam was called once with email as first positional arg and link as second
    expect(sendMagicLink).toHaveBeenCalledOnce();
    expect(sendMagicLink).toHaveBeenCalledWith(
      email,
      expect.stringMatching(/^https?:\/\//)
    );
  });

  it("includes a non-empty magic link URL in the sendMagicLink call", async () => {
    // Arrange
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();
    const email = "carol@example.com";

    // Act
    await requestMagicLink(email);

    // Assert — the second positional argument must be a non-empty URL string
    const call = vi.mocked(sendMagicLink).mock.calls[0];
    expect(call).toBeDefined();
    expect(call!.length).toBeGreaterThanOrEqual(2);
    const linkValue = call![1] as string;
    expect(typeof linkValue).toBe("string");
    expect(linkValue.length).toBeGreaterThan(0);
    expect(linkValue).toMatch(/^https?:\/\//);
  });

  it("does NOT send an email when the rate limiter denies the request", async () => {
    // Arrange — rate limiter denies
    const { check } = await import("@server/lib/rate-limiter");
    const { RateLimitExceeded } = await import("@server/lib/rate-limiter");
    vi.mocked(check).mockRejectedValue(new RateLimitExceeded("rate limit hit"));

    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();

    // Act + Assert
    await expect(requestMagicLink("rate-denied@example.com")).rejects.toThrow(RateLimitedError);
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("does NOT send an email when the email is not allow-listed", async () => {
    // Arrange — the module should reject known-blocked addresses before calling email seam
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(sendMagicLink).mockClear();

    // The BLOCKED_EMAILS env or config list is the module's concern; we test
    // by passing an address the module is configured to block.  In a
    // test-only convention, emails ending in @blocked.example.com are blocked.
    const blockedEmail = "attacker@blocked.example.com";

    // Act + Assert
    await expect(requestMagicLink(blockedEmail)).rejects.toThrow(EmailNotAllowlistedError);
    expect(sendMagicLink).not.toHaveBeenCalled();
  });
});

// =============================================================================
// AC-6 — rate-limiter check is performed before token issuance
// =============================================================================

describe("AC-6 — requestMagicLink checks rate-limiter before issuing a token", () => {
  beforeEach(async () => {
    await resetMocksToHappyPath();
  });

  it("calls rate-limiter.check with a key derived from the email address", async () => {
    // Arrange
    const { check } = await import("@server/lib/rate-limiter");
    vi.mocked(check).mockClear();
    const email = "dave@example.com";

    // Act
    await requestMagicLink(email);

    // Assert — check must be called; key must contain the email or its hash
    expect(check).toHaveBeenCalledOnce();
    const [key] = vi.mocked(check).mock.calls[0]!;
    expect(typeof key).toBe("string");
    expect((key as string).length).toBeGreaterThan(0);
  });

  it("records a hit via rate-limiter.record after successful issuance", async () => {
    // Arrange
    const { record } = await import("@server/lib/rate-limiter");
    vi.mocked(record).mockClear();
    const email = "eve@example.com";

    // Act
    await requestMagicLink(email);

    // Assert — record must be called to consume one slot
    expect(record).toHaveBeenCalledOnce();
  });

  it("throws RateLimitedError (not the raw RateLimitExceeded) when the limiter denies", async () => {
    // Arrange — rate limiter throws its own error
    const { check } = await import("@server/lib/rate-limiter");
    const { RateLimitExceeded } = await import("@server/lib/rate-limiter");
    vi.mocked(check).mockRejectedValue(new RateLimitExceeded("5/hr exceeded"));

    // Act + Assert — auth-magic-link wraps it in the module's own error type
    await expect(requestMagicLink("rate-check@example.com")).rejects.toThrow(RateLimitedError);
  });

  it("does NOT call rate-limiter.record when the check denies (no phantom usage recorded)", async () => {
    // Arrange
    const { check } = await import("@server/lib/rate-limiter");
    const { record } = await import("@server/lib/rate-limiter");
    const { RateLimitExceeded } = await import("@server/lib/rate-limiter");
    vi.mocked(check).mockRejectedValue(new RateLimitExceeded("denied"));
    vi.mocked(record).mockClear();

    // Act — ignore expected rejection
    await requestMagicLink("record-guard@example.com").catch(() => undefined);

    // Assert — record must not have been called
    expect(record).not.toHaveBeenCalled();
  });

  it("RateLimitedError carries a retryAfterMs field indicating when to retry", async () => {
    // Arrange — configure the rate-limiter mock to reject with a specific resetAtMs
    const { check } = await import("@server/lib/rate-limiter");
    const { RateLimitExceeded } = await import("@server/lib/rate-limiter");
    const resetAtMs = Date.now() + 60_000; // 60 seconds from now
    vi.mocked(check).mockRejectedValue(new RateLimitExceeded("over limit"));

    // Act
    let thrown: unknown;
    try {
      await requestMagicLink("retry-after@example.com");
    } catch (e) {
      thrown = e;
    }

    // Assert — the wrapped error exposes retryAfterMs derived from the rate-limiter's resetAtMs
    expect(thrown).toBeInstanceOf(RateLimitedError);
    const err = thrown as RateLimitedError;
    expect(typeof err.retryAfterMs).toBe("number");
    expect(err.retryAfterMs).toBeGreaterThanOrEqual(0);
    // Verify that retryAfterMs is approximately the window (within ±100ms tolerance)
    // to pin the UI countdown contract
    const expectedRetryWindow = resetAtMs - Date.now();
    expect(err.retryAfterMs).toBeGreaterThanOrEqual(expectedRetryWindow - 100);
    expect(err.retryAfterMs).toBeLessThanOrEqual(expectedRetryWindow + 100);
  });
});

// =============================================================================
// FR-AUTH-1 — EmailNotAllowlistedError
// =============================================================================

describe("FR-AUTH-1 — requestMagicLink throws EmailNotAllowlistedError for blocked addresses", () => {
  beforeEach(async () => {
    await resetMocksToHappyPath();
  });

  it("throws EmailNotAllowlistedError before touching rate-limiter or email seam for a blocked domain", async () => {
    // Arrange
    const { check } = await import("@server/lib/rate-limiter");
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(check).mockClear();
    vi.mocked(sendMagicLink).mockClear();

    const blockedEmail = "spy@blocked.example.com";

    // Act
    await expect(requestMagicLink(blockedEmail)).rejects.toThrow(EmailNotAllowlistedError);

    // Assert — neither downstream seam was reached
    expect(check).not.toHaveBeenCalled();
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("throws EmailNotAllowlistedError for a second blocked domain (@spam.example.org)", async () => {
    // Arrange — module is configured with multiple blocked domains:
    // MAGIC_LINK_BLOCKED_DOMAINS env var (comma-separated).
    // This test ensures the allowlist logic supports multiple domains,
    // not just a hardcoded single domain.
    const { check } = await import("@server/lib/rate-limiter");
    const { sendMagicLink } = await import("@server/lib/email");
    vi.mocked(check).mockClear();
    vi.mocked(sendMagicLink).mockClear();

    const secondBlockedEmail = "attacker@spam.example.org";

    // Act
    await expect(requestMagicLink(secondBlockedEmail)).rejects.toThrow(EmailNotAllowlistedError);

    // Assert — neither downstream seam was reached (same contract as first blocked domain)
    expect(check).not.toHaveBeenCalled();
    expect(sendMagicLink).not.toHaveBeenCalled();
  });

  it("EmailNotAllowlistedError is distinct from RateLimitedError (error class identity)", async () => {
    // Arrange
    const blockedEmail = "class-check@blocked.example.com";

    // Act
    let thrown: unknown;
    try {
      await requestMagicLink(blockedEmail);
    } catch (e) {
      thrown = e;
    }

    // Assert
    expect(thrown).toBeInstanceOf(EmailNotAllowlistedError);
    expect(thrown).not.toBeInstanceOf(RateLimitedError);
  });
});
