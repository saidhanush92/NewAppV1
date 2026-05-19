/**
 * Module augmentation — saved-list-ui (G7B)
 *
 * Adds the contract://saved-list-page and contract://unsave-article
 * bindings consumed by SavedListScreen. The saved-api module exports
 * list() and unsave(); these declarations expose the aliased names
 * (getSavedPage, unsaveArticle) that the test boundary mocks expect.
 *
 * getSavedPage returns a page whose items are NormalizedArticle[]
 * (the shared-types shape, not the raw SavedRow[] from the store).
 */

import type { NormalizedArticle } from "@shared-types";

declare module "@server/api/saved" {
  export interface SavedPageOptions {
    cursor?: string;
    limit: number;
  }

  export interface NormalizedSavedPage {
    items: NormalizedArticle[];
    nextCursor: string | null;
    total: number;
  }

  /** contract://saved-list-page — paginated list of saved articles */
  export function getSavedPage(
    userId: string,
    opts: SavedPageOptions
  ): Promise<NormalizedSavedPage>;

  /** contract://unsave-article — removes an article from the saved list */
  export function unsaveArticle(
    userId: string,
    articleId: string
  ): Promise<void>;
}
