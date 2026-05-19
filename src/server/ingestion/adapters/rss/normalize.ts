/**
 * normalize() — maps an RssFeed object to NormalizedArticle[].
 *
 * Pure function: no HTTP, no side effects.
 * Throws SchemaValidationFailed for structurally invalid feed input.
 * Per-item failures are isolated: invalid items are silently dropped.
 * Stale items (publishedAt < ingestionDate - 7 days) are dropped.
 * The T-7d boundary is inclusive (exactly 7 days old is kept).
 */

import { randomUUID } from 'crypto';
import type { NormalizedArticle } from '@shared-types/index';
import { SchemaValidationFailed } from '@shared-types/errors';
import type { RssFeed, RssItem } from './types';
import { canonicalizeUrl } from './parse-xml';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Derives the source string from an article URL.
 * Returns the lowercased hostname (without port).
 */
function deriveSource(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
}

/**
 * Parses a date string into a Date. Returns null on failure.
 */
function parsePubDate(raw: string | null | undefined): Date | null {
  if (!raw) {
    return null;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

/**
 * Attempts to normalize a single RSS item into a NormalizedArticle.
 * Returns null when the item is invalid (missing required fields).
 */
function normalizeItem(
  item: RssItem,
  channelTitle: string | undefined,
  cutoff: Date,
): NormalizedArticle | null {
  // Require non-empty link
  if (!item.link || item.link.trim() === '') {
    return null;
  }

  // Require non-empty title
  if (!item.title || item.title.trim() === '') {
    return null;
  }

  // Require valid pubDate
  const publishedAt = parsePubDate(item.pubDate);
  if (!publishedAt) {
    return null;
  }

  // Drop stale articles — strictly less than cutoff
  if (publishedAt.getTime() < cutoff.getTime()) {
    return null;
  }

  const url = canonicalizeUrl(item.link.trim());
  const source = deriveSource(item.link.trim());

  return {
    id: randomUUID(),
    url,
    canonicalUrl: url,
    title: item.title.trim(),
    bodyExcerpt: item.description?.trim() ?? '',
    publishedAt,
    source,
    topic: 'tech',
    additionalSources: [],
    dedupStatus: 'pending',
    summary: null,
    summaryFailed: false,
    summaryFailedReason: null,
  };
}

/**
 * Normalizes an RssFeed into an array of NormalizedArticle.
 *
 * @param feed - Parsed RSS feed object
 * @param ingestionDate - Reference date for the 7-day stale cutoff
 * @returns Array of normalized articles (stale and invalid items dropped)
 * @throws SchemaValidationFailed when feed is null or has no channel
 */
export function normalize(feed: RssFeed, ingestionDate: Date): NormalizedArticle[] {
  if (feed === null || feed === undefined) {
    throw new SchemaValidationFailed('Feed input is null or undefined');
  }

  if (!feed.channel) {
    throw new SchemaValidationFailed('RSS feed is missing required <channel> element');
  }

  const cutoff = new Date(ingestionDate.getTime() - SEVEN_DAYS_MS);
  const channelTitle = feed.channel.title;

  // Normalize item to always be an array
  const rawItems = feed.channel.item;
  const items: RssItem[] = rawItems === undefined || rawItems === null
    ? []
    : Array.isArray(rawItems)
      ? rawItems
      : [rawItems];

  const result: NormalizedArticle[] = [];

  for (const item of items) {
    const normalized = normalizeItem(item, channelTitle, cutoff);
    if (normalized !== null) {
      result.push(normalized);
    }
  }

  return result;
}
