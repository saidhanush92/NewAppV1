/**
 * Unit tests — ingestion-rss: normalize()
 *
 * normalize() is a pure function that maps a parsed RSS feed object to an
 * array of NormalizedArticle. No HTTP, no side effects.
 *
 * AC covered:
 *   AC-11 — All ingested articles normalized to common schema
 *   AC-12 — Articles older than 7 days are not ingested (stale-date filtering)
 *   AC-13 — Per-article failures do not halt the batch
 *
 * Mocking policy: none — normalize() is pure. No network, no external boundary.
 *
 * Phase: G7B — unit tests, frozen seams, RED phase (no implementation yet).
 */

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Public API — these imports WILL FAIL until the implementation exists (RED phase).
import { normalize } from '@server/ingestion/adapters/rss';
import { SchemaValidationFailed } from '@shared-types/errors';

// ---------------------------------------------------------------------------
// Inline types matching the NormalizedArticle contract
// ---------------------------------------------------------------------------

type NormalizedArticle = {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  bodyExcerpt: string;
  publishedAt: Date;
  source: string;
  topic: string;
  additionalSources: string[];
  dedupStatus: 'canonical' | 'duplicate' | 'pending';
  summary: string | null;
  summaryFailed: boolean;
  summaryFailedReason: string | null;
};

// ---------------------------------------------------------------------------
// RSS feed shape that normalize() accepts (RssFeed input type)
// ---------------------------------------------------------------------------

type RssItem = {
  title?: string | null;
  link?: string | null;
  description?: string | null;
  pubDate?: string | null;
  guid?: string | null;
};

type RssFeed = {
  channel?: {
    title?: string;
    link?: string;
    description?: string;
    item?: RssItem | RssItem[];
  };
};

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function loadXmlFixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf-8');
}

/**
 * Creates a minimal valid RssFeed object with a single item.
 * Use overrides to introduce malformed fields for negative tests.
 */
function makeRssFeed(itemOverrides: Partial<RssItem> = {}, feedOverrides: Partial<{ channelTitle: string }> = {}): RssFeed {
  return {
    channel: {
      title: feedOverrides.channelTitle ?? 'TechCrunch',
      link: 'https://techcrunch.com',
      description: 'Technology news',
      item: [
        {
          title: 'AI Startup Raises $500M in Series C',
          link: 'https://techcrunch.com/2026/05/17/ai-startup-raises-500m/',
          description: 'A leading AI startup announced a massive funding round.',
          pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          guid: 'https://techcrunch.com/2026/05/17/ai-startup-raises-500m/',
          ...itemOverrides,
        },
      ],
    },
  };
}

// Reference date that tests pin to (matches fixture pubDate: 2026-05-17)
const INGESTION_DATE = new Date('2026-05-17T12:00:00Z');
// 8 days ago — well outside 7-day window
const STALE_DATE = new Date(INGESTION_DATE.getTime() - 8 * 24 * 60 * 60 * 1000);
// 3 days ago — within 7-day window
const RECENT_DATE = new Date(INGESTION_DATE.getTime() - 3 * 24 * 60 * 60 * 1000);

// ---------------------------------------------------------------------------
// AC-11: Schema normalization — field mapping
// ---------------------------------------------------------------------------

describe('AC-11 — normalize maps RSS item fields to NormalizedArticle schema', () => {
  it('maps the item link to the url field', () => {
    const feed = makeRssFeed({ link: 'https://techcrunch.com/2026/05/17/article/' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(typeof results[0]!.url).toBe('string');
    expect(results[0]!.url).toContain('techcrunch.com');
  });

  it('maps the item link to the canonicalUrl field', () => {
    const feed = makeRssFeed({ link: 'https://techcrunch.com/2026/05/17/article/' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(typeof results[0]!.canonicalUrl).toBe('string');
    expect(results[0]!.canonicalUrl).toContain('techcrunch.com');
  });

  it('maps the item title to the title field', () => {
    const feed = makeRssFeed({ title: 'Quantum Leap in Processor Speed Announced' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.title).toBe('Quantum Leap in Processor Speed Announced');
  });

  it('maps the item description to bodyExcerpt', () => {
    const feed = makeRssFeed({ description: 'A short excerpt of the article body.' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.bodyExcerpt).toBe('A short excerpt of the article body.');
  });

  it('maps pubDate as an RFC-2822 string to a Date instance in publishedAt', () => {
    const feed = makeRssFeed({ pubDate: 'Sun, 17 May 2026 08:00:00 +0000' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.publishedAt).toBeInstanceOf(Date);
    expect(results[0]!.publishedAt.getFullYear()).toBe(2026);
    expect(results[0]!.publishedAt.getMonth()).toBe(4); // 0-indexed May
    expect(results[0]!.publishedAt.getDate()).toBe(17);
  });

  it('derives source from the lowercased hostname of the article link URL', () => {
    const feed = makeRssFeed({ link: 'https://www.TechCrunch.com/2026/05/17/article/' });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.source).toMatch(/techcrunch\.com/i);
    // Must be lowercase
    expect(results[0]!.source).toBe(results[0]!.source.toLowerCase());
  });

  it('sets dedupStatus to "pending" on every normalized article', () => {
    const feed = makeRssFeed();

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.dedupStatus).toBe('pending');
  });

  it('sets summaryFailed to false on every normalized article', () => {
    const feed = makeRssFeed();

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.summaryFailed).toBe(false);
  });

  it('sets summaryFailedReason to null on every normalized article', () => {
    const feed = makeRssFeed();

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.summaryFailedReason).toBeNull();
  });

  it('sets additionalSources to an empty array on every normalized article', () => {
    const feed = makeRssFeed();

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(Array.isArray(results[0]!.additionalSources)).toBe(true);
    expect(results[0]!.additionalSources).toHaveLength(0);
  });

  it('assigns a non-empty string id to every normalized article', () => {
    const feed = makeRssFeed();

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(typeof results[0]!.id).toBe('string');
    expect(results[0]!.id.length).toBeGreaterThan(0);
  });

  it('assigns unique ids when the feed contains multiple items', () => {
    const feed: RssFeed = {
      channel: {
        title: 'TechCrunch',
        link: 'https://techcrunch.com',
        item: [
          {
            title: 'Article One',
            link: 'https://techcrunch.com/article-one',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Article Two',
            link: 'https://techcrunch.com/article-two',
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(2);
    expect(results[0]!.id).not.toBe(results[1]!.id);
  });

  it('returns an array with one entry per valid RSS item in the feed', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Multi-item Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'First Story',
            link: 'https://example.com/first',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Second Story',
            link: 'https://example.com/second',
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
          {
            title: 'Third Story',
            link: 'https://example.com/third',
            pubDate: 'Sun, 17 May 2026 10:00:00 +0000',
          },
        ],
      },
    };

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(3);
  });
});

// ---------------------------------------------------------------------------
// AC-11: URL canonicalization
// ---------------------------------------------------------------------------

describe('AC-11 — normalize canonicalizes article URLs: strips tracking params, lowercases host', () => {
  it('strips utm_source from the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://techcrunch.com/article/?utm_source=rss',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('utm_source');
    expect(results[0]!.url).not.toContain('utm_source');
  });

  it('strips utm_medium from the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://techcrunch.com/article/?utm_medium=social',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('utm_medium');
  });

  it('strips utm_campaign from the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://techcrunch.com/article/?utm_campaign=newsletter-Q2',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('utm_campaign');
  });

  it('strips fbclid from the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://example.com/story?fbclid=IwAR0abc123',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('fbclid');
  });

  it('strips gclid from the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://example.com/story?gclid=TesterCId',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('gclid');
  });

  it('strips multiple tracking params simultaneously and preserves non-tracking params', () => {
    const feed = makeRssFeed({
      link: 'https://example.com/story?page=2&utm_source=rss&utm_medium=feed&fbclid=abc',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toContain('utm_source');
    expect(results[0]!.canonicalUrl).not.toContain('utm_medium');
    expect(results[0]!.canonicalUrl).not.toContain('fbclid');
    expect(results[0]!.canonicalUrl).toContain('page=2');
  });

  it('lowercases the hostname in the canonical URL', () => {
    const feed = makeRssFeed({
      link: 'https://WWW.TECHCRUNCH.COM/2026/05/17/article/',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    const hostname = new URL(results[0]!.canonicalUrl).hostname;
    expect(hostname).toBe(hostname.toLowerCase());
  });

  it('does not lowercase the URL path — path casing is preserved', () => {
    const feed = makeRssFeed({
      link: 'https://example.com/Stories/MyArticle-Title',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).toContain('/Stories/MyArticle-Title');
  });

  it('does not append a trailing question mark when all query params are tracking params', () => {
    const feed = makeRssFeed({
      link: 'https://example.com/article?utm_source=rss&utm_medium=feed',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl).not.toMatch(/\?$/);
  });

  it('normalizes scheme to https when link is http', () => {
    const feed = makeRssFeed({
      link: 'http://example.com/article',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results[0]!.canonicalUrl.startsWith('https://')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// AC-11: schema validation — reject feeds that are structurally invalid
// ---------------------------------------------------------------------------

describe('AC-11 — normalize throws SchemaValidationFailed for structurally invalid feed input', () => {
  it('throws SchemaValidationFailed when the feed has no channel property', () => {
    const malformedFeed = {} as RssFeed;

    expect(() => normalize(malformedFeed, INGESTION_DATE)).toThrow(SchemaValidationFailed);
  });

  it('throws SchemaValidationFailed when the feed argument is null', () => {
    expect(() => normalize(null as unknown as RssFeed, INGESTION_DATE)).toThrow(SchemaValidationFailed);
  });
});

// ---------------------------------------------------------------------------
// AC-12: Articles older than 7 days are dropped before dedup
// ---------------------------------------------------------------------------

describe('AC-12 — normalize drops articles with publishedAt more than 7 days before ingestion date', () => {
  it('drops an article published 8 days before the ingestion date', () => {
    const stalePubDate = STALE_DATE.toUTCString(); // 8 days ago
    const feed = makeRssFeed({ pubDate: stalePubDate });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(0);
  });

  it('includes an article published 3 days before the ingestion date (within the 7-day window)', () => {
    const recentPubDate = RECENT_DATE.toUTCString(); // 3 days ago
    const feed = makeRssFeed({
      pubDate: recentPubDate,
      link: 'https://example.com/recent-article',
      title: 'Recent Article',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(1);
  });

  it('drops only the stale article from a mixed feed and retains the fresh one', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Mixed Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Fresh Article',
            link: 'https://example.com/fresh',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000', // fresh
          },
          {
            title: 'Stale Article From 10 Days Ago',
            link: 'https://example.com/stale',
            pubDate: 'Thu, 07 May 2026 08:00:00 +0000', // stale
          },
        ],
      },
    };

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('Fresh Article');
  });

  it('drops all articles when the entire feed is stale', () => {
    const feed: RssFeed = {
      channel: {
        title: 'All Stale Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Old Story One',
            link: 'https://example.com/old-1',
            pubDate: 'Sat, 01 May 2026 08:00:00 +0000',
          },
          {
            title: 'Old Story Two',
            link: 'https://example.com/old-2',
            pubDate: 'Fri, 30 Apr 2026 08:00:00 +0000',
          },
        ],
      },
    };

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(0);
  });

  it('returns a plain array of NormalizedArticles (droppedStale is surfaced by fetchBatch)', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Stale Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Fresh',
            link: 'https://example.com/fresh',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Stale One',
            link: 'https://example.com/stale-1',
            pubDate: 'Thu, 07 May 2026 08:00:00 +0000',
          },
          {
            title: 'Stale Two',
            link: 'https://example.com/stale-2',
            pubDate: 'Wed, 06 May 2026 08:00:00 +0000',
          },
        ],
      },
    };

    const result = normalize(feed, INGESTION_DATE);

    // normalize returns a plain NormalizedArticle[] array only
    expect(Array.isArray(result)).toBe(true);
    expect(result).toBeInstanceOf(Array);
    expect(result).toHaveLength(1);
    expect(result[0]!.title).toBe('Fresh');
  });

  it('includes an article published exactly 7 days before the ingestion date (inclusive boundary)', () => {
    // T - 7d (exactly): 2026-05-17 12:00:00Z - 7 days = 2026-05-10 12:00:00Z
    const exactly7DaysAgo = new Date(INGESTION_DATE.getTime() - 7 * 24 * 60 * 60 * 1000);
    const rfcDate = exactly7DaysAgo.toUTCString();
    const feed = makeRssFeed({
      pubDate: rfcDate,
      link: 'https://example.com/7-days-old',
      title: 'Article at 7 Day Boundary',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('Article at 7 Day Boundary');
  });

  it('drops an article published 7 days and 1 second before the ingestion date (exclusive boundary)', () => {
    // T - 7d - 1s: just beyond the 7-day window
    const justBeyond7Days = new Date(INGESTION_DATE.getTime() - (7 * 24 * 60 * 60 * 1000 + 1000));
    const rfcDate = justBeyond7Days.toUTCString();
    const feed = makeRssFeed({
      pubDate: rfcDate,
      link: 'https://example.com/just-stale',
      title: 'Article Just Beyond 7 Days',
    });

    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);

    expect(results).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// AC-13: Per-article failures do not halt the batch
// ---------------------------------------------------------------------------

describe('AC-13 — normalize isolates per-article failures and continues processing the batch', () => {
  it('discards an item with a null link and returns the remaining valid items without throwing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Missing Link Article',
            link: null,
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('Valid Article');
  });

  it('discards an item with an undefined link and continues processing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'No Link Article',
            link: undefined,
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
  });

  it('discards an item with an empty string link and continues processing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Empty Link',
            link: '',
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
  });

  it('discards an item with a null title and continues processing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: null,
            link: 'https://example.com/no-title',
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('Valid Article');
  });

  it('discards an item with an empty string title and continues processing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: '',
            link: 'https://example.com/empty-title',
            pubDate: 'Sun, 17 May 2026 09:00:00 +0000',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
  });

  it('discards an item with an invalid pubDate that cannot be parsed as a Date', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Bad Date Article',
            link: 'https://example.com/bad-date',
            pubDate: 'not-a-date',
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
    expect(results[0]!.title).toBe('Valid Article');
  });

  it('discards an item with a null pubDate and continues processing', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Partial Feed',
        link: 'https://example.com',
        item: [
          {
            title: 'Valid Article',
            link: 'https://example.com/valid',
            pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
          },
          {
            title: 'Null Date Article',
            link: 'https://example.com/null-date',
            pubDate: null,
          },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(1);
  });

  it('returns an empty array (not throws) when every item in the feed is invalid', () => {
    const feed: RssFeed = {
      channel: {
        title: 'All Invalid Feed',
        link: 'https://example.com',
        item: [
          { title: null, link: null, pubDate: null },
          { title: '', link: '', pubDate: 'not-a-date' },
        ],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(0);
  });

  it('processes 47 valid items and discards 3 invalid ones from a 50-item feed', () => {
    // Arrange — 50 items: 47 valid, 3 with null link (simulating malformed entries)
    const items: RssItem[] = Array.from({ length: 47 }, (_, i) => ({
      title: `Valid Article ${i + 1}`,
      link: `https://example.com/valid-${i + 1}`,
      pubDate: 'Sun, 17 May 2026 08:00:00 +0000',
    }));

    const invalidItems: RssItem[] = [
      { title: 'Malformed One', link: null, pubDate: 'Sun, 17 May 2026 08:00:00 +0000' },
      { title: null, link: 'https://example.com/no-title', pubDate: 'Sun, 17 May 2026 08:00:00 +0000' },
      { title: 'Bad Date', link: 'https://example.com/bad-date', pubDate: 'INVALID' },
    ];

    const feed: RssFeed = {
      channel: {
        title: 'Large Feed',
        link: 'https://example.com',
        item: [...items, ...invalidItems],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(47);
  });

  it('returns an empty array without throwing when the channel has no items at all', () => {
    const feed: RssFeed = {
      channel: {
        title: 'Empty Feed',
        link: 'https://example.com',
        item: [],
      },
    };

    expect(() => normalize(feed, INGESTION_DATE)).not.toThrow();
    const results: NormalizedArticle[] = normalize(feed, INGESTION_DATE);
    expect(results).toHaveLength(0);
  });
});
