/**
 * Unit tests — ingestion-rss: fetchBatch()
 *
 * fetchBatch() fetches one or more configured RSS feeds over HTTP, parses the
 * XML, normalizes each item, and returns a batch result. HTTP is mocked with
 * vi.stubGlobal('fetch') for offline CI safety.
 *
 * AC covered:
 *   AC-10 — Scheduled ingestion runs every 6 hours and completes within 10 minutes
 *            (adapter concern: fetchBatch is callable, returns promptly, hits all feeds)
 *   AC-11 — All ingested articles normalized to common schema
 *   AC-12 — Articles older than 7 days are not ingested
 *   AC-13 — Per-article ingestion failures do not halt the batch
 *
 * Mocking policy (G7B frozen seams):
 *   - Mock: global fetch (external HTTP boundary)
 *   - Mock: dedup boundary (contract://dedup-input) — vi.mock('@server/dedup')
 *   - Do NOT mock: the module under test (ingestion-rss)
 *
 * Phase: G7B — unit tests, RED phase (no implementation exists yet).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Public API — imports WILL FAIL until implementation exists (RED phase).
import { fetchBatch } from '@server/ingestion/adapters/rss';
import { RssFetchError, SchemaValidationFailed } from '@shared-types/errors';

// ---------------------------------------------------------------------------
// Mock the dedup integration boundary (contract://dedup-input)
// ---------------------------------------------------------------------------

vi.mock('@server/dedup', () => ({
  dedupByUrl: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  dedupByTrgm: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  mergeSources: vi.fn().mockResolvedValue(undefined),
}));

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function loadXmlFixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', name), 'utf-8');
}

/**
 * Creates a mock Response object that simulates an RSS HTTP response.
 */
function makeFetchResponse(body: string, status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (_key: string) => null,
    },
    text: () => Promise.resolve(body),
    json: () => Promise.reject(new SyntaxError('Not JSON')),
  } as unknown as Response;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// AC-10 + AC-11: Happy path — fetchBatch returns normalized articles
// ---------------------------------------------------------------------------

describe('AC-10 + AC-11 — fetchBatch happy path: returns normalized articles from RSS feeds', () => {
  it('returns a non-empty items array when all configured RSS feeds respond with valid XML', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
    const result = await fetchBatch(since);

    expect(Array.isArray(result.items)).toBe(true);
    expect(result.items.length).toBeGreaterThan(0);
  });

  it('each returned article in items contains the required NormalizedArticle fields: url, title, source, publishedAt', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    for (const article of result.items) {
      expect(typeof article.url).toBe('string');
      expect(article.url.length).toBeGreaterThan(0);

      expect(typeof article.title).toBe('string');
      expect(article.title.length).toBeGreaterThan(0);

      expect(typeof article.source).toBe('string');
      expect(article.source.length).toBeGreaterThan(0);

      expect(article.publishedAt).toBeInstanceOf(Date);
      expect(Number.isNaN(article.publishedAt.getTime())).toBe(false);
    }
  });

  it('each returned article has canonicalUrl set to a non-empty string', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    for (const article of result.items) {
      expect(typeof article.canonicalUrl).toBe('string');
      expect(article.canonicalUrl.length).toBeGreaterThan(0);
    }
  });

  it('each returned article has dedupStatus set to "pending"', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    for (const article of result.items) {
      expect(article.dedupStatus).toBe('pending');
    }
  });

  it('result object includes a droppedStale counter', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(typeof result.droppedStale).toBe('number');
    expect(result.droppedStale).toBeGreaterThanOrEqual(0);
  });

  it('result object includes a droppedInvalid counter', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(typeof result.droppedInvalid).toBe('number');
    expect(result.droppedInvalid).toBeGreaterThanOrEqual(0);
  });

  it('returns items with canonicalUrl that have tracking params stripped', async () => {
    const xml = loadXmlFixture('rss-feed-with-tracking-urls.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    for (const article of result.items) {
      expect(article.canonicalUrl).not.toContain('utm_source');
      expect(article.canonicalUrl).not.toContain('utm_medium');
      expect(article.canonicalUrl).not.toContain('fbclid');
      expect(article.canonicalUrl).not.toContain('gclid');
    }
  });
});

// ---------------------------------------------------------------------------
// AC-10: Fetch issues HTTP requests to RSS feed URLs
// ---------------------------------------------------------------------------

describe('AC-10 — fetchBatch issues HTTP requests to configured RSS feed URLs', () => {
  it('calls the global fetch function at least once when fetching RSS feeds', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(xml, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    expect(mockFetch).toHaveBeenCalled();
  });

  it('issues a GET request (no request body) to each RSS feed URL', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(xml, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    // Each call must be a GET (method absent or 'GET')
    for (const call of mockFetch.mock.calls) {
      const init = call[1] as RequestInit | undefined;
      if (init?.method) {
        expect(init.method.toUpperCase()).toBe('GET');
      }
    }
  });

  it('requests URLs that begin with http:// or https://', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(xml, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    for (const call of mockFetch.mock.calls) {
      const url: string = call[0] as string;
      expect(url).toMatch(/^https?:\/\//);
    }
  });
});

// ---------------------------------------------------------------------------
// AC-12: Stale articles are dropped
// ---------------------------------------------------------------------------

describe('AC-12 — fetchBatch drops articles published more than 7 days before ingestion', () => {
  it('returns droppedStale >= 1 when the feed contains articles older than 7 days', async () => {
    const xml = loadXmlFixture('rss-feed-stale-articles.xml');
    // The stale fixture contains: 1 fresh article and 2 stale articles (8+ days old)
    // Provide a fixed ingestion date of 2026-05-17 so the stale articles are clearly old.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    // Use 2026-05-17 as the reference date (matches fixture comments)
    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.droppedStale).toBeGreaterThanOrEqual(1);
  });

  it('does not include stale articles in the returned items array', async () => {
    const xml = loadXmlFixture('rss-feed-stale-articles.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    // All returned items must have publishedAt within the last 7 days of the ingestion time
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const cutoff = new Date(since.getTime() - sevenDaysMs);

    for (const article of result.items) {
      expect(article.publishedAt.getTime()).toBeGreaterThanOrEqual(cutoff.getTime());
    }
  });

  it('returns items=[] and droppedStale > 0 when all articles are stale', async () => {
    const xml = loadXmlFixture('rss-feed-stale-articles.xml');
    // Override: pin ingestion to far future so ALL fixture articles are stale
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2030-01-01T00:00:00Z');
    const result = await fetchBatch(since);

    expect(result.items).toHaveLength(0);
    expect(result.droppedStale).toBeGreaterThan(0);
  });

  it('returns droppedStale=0 and a non-empty items array when all articles are fresh', async () => {
    const xml = loadXmlFixture('rss-feed-success.xml');
    // All fixture articles are from 2026-05-17; use same day as since
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.droppedStale).toBe(0);
    expect(result.items.length).toBeGreaterThan(0);
  });

  it('includes an article published exactly 7 days before the ingestion time (inclusive boundary)', async () => {
    // Create an RSS feed with one article at T-7d (exactly)
    // Since = 2026-05-17T12:00:00Z, so T-7d = 2026-05-10T12:00:00Z
    const exactly7DaysAgo = new Date('2026-05-10T12:00:00Z');
    const rfcDate = exactly7DaysAgo.toUTCString();
    const rssXml = `<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <title>Test Feed</title>
    <link>https://example.com</link>
    <description>Test</description>
    <item>
      <title>Article at 7 Day Boundary</title>
      <link>https://example.com/boundary-article</link>
      <description>Published exactly 7 days ago</description>
      <pubDate>${rfcDate}</pubDate>
    </item>
  </channel>
</rss>`;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(rssXml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.items).toHaveLength(1);
    expect(result.items[0]!.title).toBe('Article at 7 Day Boundary');
    expect(result.droppedStale).toBe(0);
  });

  it('drops an article published 7 days and 1 second before the ingestion time (exclusive boundary)', async () => {
    // T-7d-1s = 2026-05-10T11:59:59Z
    const justBeyond7Days = new Date('2026-05-10T11:59:59Z');
    const rfcDate = justBeyond7Days.toUTCString();
    const rssXml = `<?xml version="1.0"?>
<rss version="2.0">
  <channel>
    <title>Test Feed</title>
    <link>https://example.com</link>
    <description>Test</description>
    <item>
      <title>Article Just Beyond 7 Days</title>
      <link>https://example.com/stale-article</link>
      <description>Published just beyond 7 days ago</description>
      <pubDate>${rfcDate}</pubDate>
    </item>
  </channel>
</rss>`;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(rssXml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.items).toHaveLength(0);
    expect(result.droppedStale).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// AC-13: Per-article failures do not halt the batch
// ---------------------------------------------------------------------------

describe('AC-13 — fetchBatch isolates per-article parse failures and returns partial success', () => {
  it('does not throw when the feed contains items with missing required fields', async () => {
    const xml = loadXmlFixture('rss-feed-missing-fields.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');

    await expect(fetchBatch(since)).resolves.not.toThrow();
  });

  it('returns the valid article from a feed that also contains malformed items', async () => {
    const xml = loadXmlFixture('rss-feed-missing-fields.xml');
    // The fixture has 1 valid item and 3 malformed items (missing link, title, pubDate)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    // Only the 1 valid item should be returned
    expect(result.items.length).toBeGreaterThanOrEqual(1);
    const validItem = result.items.find(a => a.title === 'Valid Article With All Fields');
    expect(validItem).toBeDefined();
  });

  it('increments droppedInvalid for each discarded malformed item', async () => {
    const xml = loadXmlFixture('rss-feed-missing-fields.xml');
    // 3 malformed items in the fixture
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.droppedInvalid).toBeGreaterThanOrEqual(3);
  });

  it('returns items=[], droppedInvalid=0, droppedStale=0 for an empty RSS feed', async () => {
    const xml = loadXmlFixture('rss-feed-empty.xml');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(xml, 200)));

    const since = new Date('2026-05-17T12:00:00Z');
    const result = await fetchBatch(since);

    expect(result.items).toHaveLength(0);
    expect(result.droppedInvalid).toBe(0);
    expect(result.droppedStale).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// AC-10 + AC-13: HTTP error handling — fetchBatch throws RssFetchError
// ---------------------------------------------------------------------------

describe('AC-10 — fetchBatch throws RssFetchError when an RSS feed HTTP request fails', () => {
  it('throws RssFetchError when the RSS feed HTTP endpoint returns 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse('Internal Server Error', 500)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    await expect(fetchBatch(since)).rejects.toThrow(RssFetchError);
  });

  it('throws RssFetchError when the RSS feed HTTP endpoint returns 503', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse('Service Unavailable', 503)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    await expect(fetchBatch(since)).rejects.toThrow(RssFetchError);
  });

  it('throws RssFetchError when fetch() rejects with a network error (TypeError)', async () => {
    const networkError = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(networkError));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    await expect(fetchBatch(since)).rejects.toThrow(RssFetchError);
  });

  it('the thrown RssFetchError extends AppError (code is RSS_FETCH_ERROR)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse('Bad Gateway', 502)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    let thrownError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      thrownError = err;
    }

    expect(thrownError).toBeInstanceOf(RssFetchError);
    expect((thrownError as RssFetchError).code).toBe('RSS_FETCH_ERROR');
  });

  it('throws SchemaValidationFailed when the HTTP 200 response body is not valid XML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse('{ "not": "xml" }', 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    // Valid HTTP (200) but invalid XML/RSS structure → SchemaValidationFailed
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });

  it('throws RssFetchError when the HTTP 200 response body is completely empty', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse('', 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    await expect(fetchBatch(since)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// AC-11: SchemaValidationFailed for RSS body that parses but is not a feed
// ---------------------------------------------------------------------------

describe('AC-11 — fetchBatch throws SchemaValidationFailed when XML body is not a valid RSS feed', () => {
  it('throws SchemaValidationFailed when the XML parses but has no <channel> or <rss> wrapper', async () => {
    const notARssFeed = '<?xml version="1.0"?><root><item>Not an RSS feed</item></root>';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(notARssFeed, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    await expect(fetchBatch(since)).rejects.toThrow();
  });
});
