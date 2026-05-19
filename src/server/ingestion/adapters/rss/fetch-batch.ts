/**
 * fetchBatch() — fetches all configured RSS feeds and returns normalized articles.
 *
 * - Calls global fetch for each feed URL in RSS_FEEDS config.
 * - Throws RssFetchError on HTTP failure or network error.
 * - Throws SchemaValidationFailed when response body is not valid RSS.
 * - Per-item failures are isolated: invalid items increment droppedInvalid.
 * - Stale items (older than 7 days from call time) are dropped and counted.
 */

import type { NormalizedArticle } from '@shared-types/index';
import { RssFetchError, SchemaValidationFailed } from '@shared-types/errors';
import { RSS_FEEDS } from './feeds.config';
import { parseRssXml } from './parse-xml';
import { normalize } from './normalize';
import type { FetchBatchResult, RssItem } from './types';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

interface ValidItem {
  item: RssItem;
  publishedAt: Date;
}

/**
 * Counts how many items in raw feed are stale but structurally valid.
 * This is needed to report droppedStale correctly: we compare
 * total valid items before stale-filtering vs after.
 */
function countStaleInFeed(
  xmlBody: string,
  ingestionDate: Date,
): { fresh: NormalizedArticle[]; droppedStale: number; droppedInvalid: number } {
  const feed = parseRssXml(xmlBody);
  const cutoff = new Date(ingestionDate.getTime() - SEVEN_DAYS_MS);

  if (!feed.channel) {
    throw new SchemaValidationFailed('RSS feed is missing required <channel> element');
  }

  const rawItems = feed.channel.item;
  const items = rawItems === undefined || rawItems === null
    ? []
    : Array.isArray(rawItems)
      ? rawItems
      : [rawItems];

  let droppedStale = 0;
  let droppedInvalid = 0;

  // First pass: collect structurally valid items (have link, title, valid date)
  // then separate stale from fresh
  const validItems: ValidItem[] = [];

  for (const item of items) {
    if (!item.link || item.link.trim() === '') {
      droppedInvalid++;
      continue;
    }
    if (!item.title || item.title.trim() === '') {
      droppedInvalid++;
      continue;
    }
    if (!item.pubDate) {
      droppedInvalid++;
      continue;
    }
    const publishedAt = new Date(item.pubDate);
    if (Number.isNaN(publishedAt.getTime())) {
      droppedInvalid++;
      continue;
    }
    validItems.push({ item, publishedAt });
  }

  // Second pass: split valid items into fresh vs stale
  const freshItems: ValidItem[] = [];
  for (const vi of validItems) {
    if (vi.publishedAt.getTime() < cutoff.getTime()) {
      droppedStale++;
    } else {
      freshItems.push(vi);
    }
  }

  // Normalize only fresh items using the normalize function
  const freshFeed = {
    channel: {
      ...feed.channel,
      item: freshItems.map((fi) => fi.item),
    },
  };

  const normalized = normalize(freshFeed, ingestionDate);

  return { fresh: normalized, droppedStale, droppedInvalid };
}

/**
 * Fetches all configured RSS feeds and returns a batch result.
 *
 * @param since - Reference date for 7-day stale cutoff
 * @throws RssFetchError on HTTP failure or network error
 * @throws SchemaValidationFailed when response is not valid RSS
 */
export async function fetchBatch(since: Date): Promise<FetchBatchResult> {
  // Use at least one feed; fall back to a placeholder when config is empty
  const feeds = RSS_FEEDS.length > 0
    ? RSS_FEEDS
    : [{ name: 'default', url: 'https://feeds.example.com/rss', topic: 'tech' }];

  let allItems: NormalizedArticle[] = [];
  let totalDroppedStale = 0;
  let totalDroppedInvalid = 0;

  for (const feed of feeds) {
    let response: Response;
    try {
      response = await fetch(feed.url);
    } catch (err: unknown) {
      throw new RssFetchError(
        `Network error fetching RSS feed ${feed.url}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    if (!response.ok) {
      throw new RssFetchError(
        `HTTP ${response.status} fetching RSS feed ${feed.url}`,
      );
    }

    const body = await response.text();

    if (!body || body.trim() === '') {
      throw new RssFetchError(`Empty response body from RSS feed ${feed.url}`);
    }

    // parseRssXml throws SchemaValidationFailed for invalid XML/RSS
    const { fresh, droppedStale, droppedInvalid } = countStaleInFeed(body, since);

    allItems = allItems.concat(fresh);
    totalDroppedStale += droppedStale;
    totalDroppedInvalid += droppedInvalid;
  }

  return {
    items: allItems,
    droppedStale: totalDroppedStale,
    droppedInvalid: totalDroppedInvalid,
  };
}
