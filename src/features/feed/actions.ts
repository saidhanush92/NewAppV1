"use server";

/**
 * Server actions for feed operations.
 * Used by SwipeDeck (client component) to save/dismiss/undo articles.
 */

import { readSession } from "@server/auth/session/index";
import * as savedStore from "@server/stores/saved";
import * as dismissedStore from "@server/stores/dismissed";

/**
 * Save an article for the authenticated user.
 * Requires valid session cookie.
 */
export async function saveArticleFromFeed(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await savedStore.save(session.user.id, articleId);
}

/**
 * Dismiss an article for the authenticated user.
 * Requires valid session cookie.
 */
export async function dismissArticleFromFeed(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await dismissedStore.dismiss(session.user.id, articleId);
}

/**
 * Undo a dismiss for the authenticated user.
 * Requires valid session cookie.
 */
export async function undoDismissArticle(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await dismissedStore.undoDismissWithinGrace(session.user.id, articleId);
}
