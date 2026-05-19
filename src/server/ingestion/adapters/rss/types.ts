/**
 * Internal types for the RSS ingestion adapter.
 */

import type { NormalizedArticle } from '@shared-types/index';

export interface RssItem {
  title?: string | null;
  link?: string | null;
  description?: string | null;
  pubDate?: string | null;
  guid?: string | null;
}

export interface RssFeed {
  channel?: {
    title?: string;
    link?: string;
    description?: string;
    item?: RssItem | RssItem[];
  };
}

export interface FetchBatchResult {
  items: NormalizedArticle[];
  droppedStale: number;
  droppedInvalid: number;
}
