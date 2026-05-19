"use server";

/**
 * Server actions for saved articles operations.
 * Used by SavedListScreen (client component) to unsave articles.
 */

import { readSession } from "@server/auth/session/index";
import * as savedApi from "@server/api/saved";
import { fetchArticleById } from "@server/api/feed";
import type { NormalizedArticle } from "@shared-types";

const PAGE_LIMIT = 20;

export interface LoadMoreSavedResult {
  articles: NormalizedArticle[];
  nextCursor: string | null;
}

/**
 * Unsave an article for the authenticated user.
 * Requires valid session cookie.
 */
export async function unsaveArticleAction(
  sessionCookie: string,
  articleId: string
): Promise<void> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  await savedApi.unsave(session.user.id, articleId);
}

/**
 * Load the next page of saved articles for the authenticated user.
 * Returns hydrated NormalizedArticle records plus the next cursor (or null).
 */
export async function loadMoreSavedAction(
  sessionCookie: string,
  cursor: string
): Promise<LoadMoreSavedResult> {
  const session = await readSession(sessionCookie);
  if (!session) {
    throw new Error("Unauthorized");
  }

  const page = await savedApi.list(session.user.id, {
    cursor,
    limit: PAGE_LIMIT,
  });

  const articles: NormalizedArticle[] = [];
  for (const row of page.items) {
    const article = await fetchArticleById(row.articleId);
    if (article) {
      articles.push(article);
    }
  }

  return {
    articles,
    nextCursor: page.nextCursor,
  };
}
