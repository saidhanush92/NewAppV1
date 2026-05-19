/**
 * saved-api — service layer wrapping saved-store + session auth.
 *
 * Public API:
 *   save(userId, articleId)           — saves an article for a user
 *   unsave(userId, articleId)         — removes a saved article (idempotent)
 *   list(userId, page)               — cursor-paginated saved list
 *   count(userId)                    — total saved count
 *   requireSessionUserId(cookie)     — session auth guard
 *   toSavedPage(rows, cursor?)       — pure helper: rows → SavedPage
 *
 * NOTE: @anthropic-ai/* imports are FORBIDDEN here (read_path_isolation).
 */

import {
  save as storeSave,
  unsave as storeUnsave,
  listByUser,
  count as storeCount,
} from "@server/stores/saved/index";
import { readSession } from "@server/auth/session/index";
import { UnauthorizedSavedAccess } from "@shared-types/errors";

export { UnauthorizedSavedAccess } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SavedRow {
  articleId: string;
  savedAt: string;
}

export interface SavedPage {
  items: SavedRow[];
  nextCursor: string | null;
}

export interface PageOptions {
  cursor?: string;
  limit: number;
}

// ---------------------------------------------------------------------------
// Auth guard
// ---------------------------------------------------------------------------

/**
 * Resolve a session cookie to a userId.
 * Throws UnauthorizedSavedAccess if the cookie is missing, unknown, or expired.
 */
export async function requireSessionUserId(cookie: string): Promise<string> {
  if (!cookie) {
    throw new UnauthorizedSavedAccess();
  }

  let session;
  try {
    session = await readSession(cookie);
  } catch {
    throw new UnauthorizedSavedAccess();
  }

  if (!session) {
    throw new UnauthorizedSavedAccess();
  }

  return session.user.id;
}

// ---------------------------------------------------------------------------
// Pure helper
// ---------------------------------------------------------------------------

/**
 * Convert raw SavedRow[] to a SavedPage.
 * cursor is propagated as nextCursor when provided, otherwise null.
 */
export function toSavedPage(rows: SavedRow[], cursor?: string): SavedPage {
  return {
    items: rows,
    nextCursor: cursor ?? null,
  };
}

// ---------------------------------------------------------------------------
// Commands (userId-explicit)
// ---------------------------------------------------------------------------

/**
 * Save an article for a user.
 * Throws AlreadySavedError if already saved (propagated from saved-store).
 */
export async function save(userId: string, articleId: string): Promise<void> {
  await storeSave(userId, articleId);
}

/**
 * Remove a saved article for a user.
 * Idempotent — does not throw if the article was not saved.
 */
export async function unsave(userId: string, articleId: string): Promise<void> {
  await storeUnsave(userId, articleId);
}

/**
 * Return a cursor-paginated page of saved articles for a user.
 */
export async function list(userId: string, page: PageOptions): Promise<SavedPage> {
  const storePage = await listByUser(userId, { cursor: page.cursor, limit: page.limit });
  return {
    items: storePage.items,
    nextCursor: storePage.nextCursor,
  };
}

/**
 * Return the total count of saved articles for a user.
 */
export async function count(userId: string): Promise<number> {
  return storeCount(userId);
}
