/**
 * ingestion-rss adapter — public API
 *
 * Exports:
 *   fetchBatch(since: Date): Promise<FetchBatchResult>
 *   normalize(feed: RssFeed, ingestionDate: Date): NormalizedArticle[]
 */

export { fetchBatch } from './fetch-batch';
export { normalize } from './normalize';
export type { RssFeed, RssItem, FetchBatchResult } from './types';
