/**
 * Token issuance and consumption for magic-link authentication.
 *
 * Tokens are cryptographically random, single-use, and expire after 15 minutes.
 * The store is in-memory (module-level Map) — designed to be replaced by a
 * database-backed implementation when persistence is required.
 *
 * State ownership: magic_link_tokens
 */

import { randomBytes } from "crypto";
import { InvalidTokenError, TokenExpiredError, TokenAlreadyUsedError } from "./errors";

// ── Constants ─────────────────────────────────────────────────────────────────

const TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes
const TOKEN_BYTES = 32; // 256-bit entropy → hex string of 64 chars

// ── Types ─────────────────────────────────────────────────────────────────────

export interface TokenEntry {
  userId: string;
  expiresAt: Date;
  used: boolean;
}

export interface TokenConsumeResult {
  userId: string;
}

// ── In-memory store ───────────────────────────────────────────────────────────

const tokenStore = new Map<string, TokenEntry>();

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Issue a new single-use magic-link token for the given userId.
 * The token is stored in-memory and expires after 15 minutes.
 */
export function issueToken(userId: string): { token: string; expiresAt: Date } {
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

  tokenStore.set(token, { userId, expiresAt, used: false });

  return { token, expiresAt };
}

/**
 * Consume a magic-link token.
 *
 * @throws {InvalidTokenError}    Token not found in the store.
 * @throws {TokenExpiredError}    Token TTL has elapsed (expiresAt <= now).
 * @throws {TokenAlreadyUsedError} Token was already consumed.
 * @returns {TokenConsumeResult}  Contains the userId associated with the token.
 */
export function consumeToken(token: string): TokenConsumeResult {
  if (!token) {
    throw new InvalidTokenError("Token must not be empty");
  }

  const entry = tokenStore.get(token);

  if (entry === undefined) {
    throw new InvalidTokenError();
  }

  if (Date.now() >= entry.expiresAt.getTime()) {
    throw new TokenExpiredError();
  }

  if (entry.used) {
    throw new TokenAlreadyUsedError();
  }

  // Mark as used — immutably replace the entry
  tokenStore.set(token, { ...entry, used: true });

  return { userId: entry.userId };
}
