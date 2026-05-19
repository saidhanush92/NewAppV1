"use server";

/**
 * Server actions for article detail operations.
 * Used by ReaderModal (client component) to save/dismiss articles.
 */

import { readSession } from "@server/auth/session/index";
import * as saved from "@server/stores/saved";
import * as dismissed from "@server/stores/dismissed";

/**
 * Save an article for the authenticated user.
 * Requires valid session cookie.
 */
export async function saveArticle(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await saved.save(session.user.id, articleId);
}

/**
 * Dismiss an article for the authenticated user.
 * Requires valid session cookie.
 */
export async function dismissArticle(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await dismissed.dismiss(session.user.id, articleId);
}
