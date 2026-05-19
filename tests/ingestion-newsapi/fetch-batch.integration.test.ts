/**
 * Integration tests for ingestion-newsapi: fetchBatch
 *
 * Phase: G7A — slice-first integration tests.
 * These tests exercise fetchBatch() through the public API end-to-end.
 * HTTP is mocked via vi.stubGlobal('fetch') for offline CI safety.
 * One live smoke test is gated on process.env.NEWSAPI_KEY.
 *
 * Return shape: Promise<{ items: NormalizedArticle[]; droppedStale: number; droppedInvalid: number }>
 *
 * AC covered: AC-10, AC-11, AC-12, AC-13, AC-15, AC-NEWSAPI-ALERT
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Import the public API — module does not exist yet (RED phase).
import { fetchBatch, NewsApiHttpError, NewsApiQuotaExceeded } from '@server/ingestion/adapters/newsapi';

// ─── Fixture helpers ─────────────────────────────────────────────────────────

function loadFixture(name: string): unknown {
  const raw = readFileSync(
    join(__dirname, 'fixtures', name),
    'utf-8'
  );
  return JSON.parse(raw);
}

function makeFetchResponse(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (key: string) => headers[key.toLowerCase()] ?? null,
    },
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
}

// ─── Shared setup ────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── AC-10 + AC-11: Happy-path fetchBatch returns normalized articles ─────────

describe('AC-10 + AC-11 — fetchBatch happy path: scheduled ingestion returns normalized articles', () => {
  it('returns a non-empty items array when the API responds with valid articles', async () => {
    const fixture = loadFixture('newsapi-success.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
    const result = await fetchBatch(since);

    expect(Array.isArray(result.items)).toBe(true);
    expect(result.items.length).toBeGreaterThan(0);
  });

  it('each returned article in items contains the required NormalizedArticle fields', async () => {
    const fixture = loadFixture('newsapi-success.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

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
      expect(article.rawSource).toBe('newsapi');
    }
  });

  it('passes the since timestamp as a from parameter in the NewsAPI request', async () => {
    const fixture = loadFixture('newsapi-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date('2026-05-17T06:00:00Z');
    await fetchBatch(since);

    const calledUrl: string = mockFetch.mock.calls[0]![0] as string;
    // The from date must appear in the request URL (ISO 8601 or equivalent)
    expect(calledUrl).toContain('2026-05-17');
  });
});

// ─── AC-11: Schema validation — articles missing required fields are rejected ──

describe('AC-11 — per-article schema validation failure is logged and does not throw', () => {
  it('rejects articles missing title or url without halting the batch (AC-13 overlap)', async () => {
    const fixture = loadFixture('newsapi-missing-fields.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    // Should not throw — partial success
    const result = await fetchBatch(since);

    // Only the 1 valid article should be returned (2 were missing url/title)
    expect(result.items.length).toBe(1);
    expect(result.items[0]!.title).toBe('Valid Article With All Fields');
  });
});

// ─── AC-12: Articles older than 7 days are dropped ───────────────────────────

describe('AC-12 — articles older than 7 days are not ingested', () => {
  it('drops articles whose publishedAt is more than 7 days before the current run time and counts droppedStale', async () => {
    const staleDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
    const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString();
    const fixture = {
      status: 'ok',
      totalResults: 2,
      articles: [
        {
          source: { id: 'techcrunch', name: 'TechCrunch' },
          author: 'Author',
          title: 'Recent Article',
          description: 'Fresh content',
          url: 'https://techcrunch.com/2026/05/17/recent/',
          urlToImage: null,
          publishedAt: recentDate,
          content: 'Content',
        },
        {
          source: { id: 'old-site', name: 'Old Site' },
          author: 'Author',
          title: 'Stale Article From 8 Days Ago',
          description: 'Old content',
          url: 'https://oldsite.com/2026/05/09/stale/',
          urlToImage: null,
          publishedAt: staleDate,
          content: 'Old content',
        },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    const titles = result.items.map((a: { title: string }) => a.title);
    expect(titles).toContain('Recent Article');
    expect(titles).not.toContain('Stale Article From 8 Days Ago');
    // AC-12: the stale counter must reflect 1 dropped article
    expect(result.droppedStale).toBe(1);
  });
});

// ─── AC-13: Per-article failures do not halt the batch ───────────────────────

describe('AC-13 — per-article ingestion failures do not halt the batch', () => {
  it('returns valid articles in items and skips malformed ones when some articles fail parsing', async () => {
    const fixture = {
      status: 'ok',
      totalResults: 3,
      articles: [
        {
          source: { id: 'tc', name: 'TechCrunch' },
          author: 'A',
          title: 'Good Article 1',
          description: 'desc',
          url: 'https://techcrunch.com/good-1/',
          urlToImage: null,
          publishedAt: new Date().toISOString(),
          content: 'c',
        },
        {
          // Missing url — should be dropped, not throw
          source: { id: 'bad', name: 'Bad Source' },
          author: 'B',
          title: 'Bad Article Missing URL',
          description: 'desc',
          url: null,
          urlToImage: null,
          publishedAt: new Date().toISOString(),
          content: 'c',
        },
        {
          source: { id: 'tc', name: 'TechCrunch' },
          author: 'C',
          title: 'Good Article 2',
          description: 'desc',
          url: 'https://techcrunch.com/good-2/',
          urlToImage: null,
          publishedAt: new Date().toISOString(),
          content: 'c',
        },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    const titles = result.items.map((a: { title: string }) => a.title);
    expect(titles).toContain('Good Article 1');
    expect(titles).toContain('Good Article 2');
    expect(titles).not.toContain('Bad Article Missing URL');
    // Exactly 2 valid articles returned
    expect(result.items.length).toBe(2);
  });
});

// ─── AC-15: NewsAPI request count stays within free tier ─────────────────────

describe('AC-15 — NewsAPI usage stays within free tier (≤100 requests/day)', () => {
  it('makes exactly one HTTP request per fetchBatch call (not multiple paged requests)', async () => {
    const fixture = loadFixture('newsapi-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    // A single fetchBatch call must issue exactly 1 HTTP request
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('targets the newsapi.org domain (not a proxy) confirming key usage is trackable', async () => {
    const fixture = loadFixture('newsapi-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    const calledUrl: string = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).toMatch(/newsapi\.org/);
  });
});

// ─── HTTP 500 error → NewsApiHttpError ───────────────────────────────────────

describe('fetchBatch HTTP error handling — throws NewsApiHttpError on 5xx', () => {
  it('throws NewsApiHttpError with the HTTP status code when the API returns 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ message: 'Internal Server Error' }, 500)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(NewsApiHttpError);
  });

  it('preserves the HTTP status code on the thrown NewsApiHttpError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ message: 'Internal Server Error' }, 500)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiHttpError);
    expect((caughtError as NewsApiHttpError).statusCode).toBe(500);
  });

  it('throws NewsApiHttpError with status 503 when the API is temporarily unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ message: 'Service Unavailable' }, 503)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiHttpError);
    expect((caughtError as NewsApiHttpError).statusCode).toBe(503);
  });
});

// ─── Finding 4: Network-level fetch rejection → NewsApiHttpError ──────────────

describe('fetchBatch network error handling — throws NewsApiHttpError on fetch Promise rejection', () => {
  it('throws NewsApiHttpError when fetch rejects with a TypeError (network failure, DNS error)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(NewsApiHttpError);
  });

  it('preserves the original TypeError as cause on the thrown NewsApiHttpError', async () => {
    const networkError = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(networkError));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiHttpError);
    expect((caughtError as NewsApiHttpError).cause).toBe(networkError);
  });
});

// ─── HTTP 429 → NewsApiQuotaExceeded ─────────────────────────────────────────

describe('fetchBatch quota handling — throws NewsApiQuotaExceeded on 429', () => {
  it('throws NewsApiQuotaExceeded when the API returns 429 (rate limit)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(
        { message: 'rateLimited', code: 'rateLimited' },
        429,
        { 'x-api-key-limit': '100' }
      )
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(NewsApiQuotaExceeded);
  });

  it('does not throw NewsApiHttpError (wrong type) on 429 — must be quota-specific error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ message: 'rateLimited' }, 429, { 'x-api-key-limit': '100' })
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    // Must be NewsApiQuotaExceeded specifically, not the generic HTTP error
    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    expect(caughtError).not.toBeInstanceOf(NewsApiHttpError);
  });

  // Finding 7: Retry-After header must be surfaced as retryAfterSeconds
  it('exposes retryAfterSeconds=3600 when the 429 response includes Retry-After: 3600', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(
        { message: 'rateLimited', code: 'rateLimited' },
        429,
        { 'x-api-key-limit': '100', 'retry-after': '3600' }
      )
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    expect((caughtError as NewsApiQuotaExceeded).retryAfterSeconds).toBe(3600);
  });
});

// ─── Schema mismatch → SchemaValidationFailed ────────────────────────────────

describe('fetchBatch schema validation — throws SchemaValidationFailed on malformed response', () => {
  it('throws SchemaValidationFailed when the API response is missing the articles array entirely', async () => {
    const fixture = loadFixture('newsapi-schema-mismatch.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    const { SchemaValidationFailed } = await import('@server/ingestion/adapters/newsapi');
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });

  // Finding 5: json() rejection must trigger SchemaValidationFailed, not pass through
  it('throws SchemaValidationFailed when response.json() rejects with SyntaxError (non-JSON body)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (_key: string) => null },
      json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON at position 0')),
      text: () => Promise.resolve('<html>error page</html>'),
    } as unknown as Response));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const { SchemaValidationFailed } = await import('@server/ingestion/adapters/newsapi');
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });
});

// ─── Finding 8: Empty articles array at fetchBatch integration level ──────────

describe('fetchBatch empty response handling — 200 with totalResults=0 and articles=[]', () => {
  it('returns items=[], droppedStale=0, droppedInvalid=0 and does not throw when API returns no articles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ status: 'ok', totalResults: 0, articles: [] }, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(result.items).toEqual([]);
    expect(result.droppedStale).toBe(0);
    expect(result.droppedInvalid).toBe(0);
  });
});

// ─── AC-NEWSAPI-ALERT: Circuit-breaker alert side-effect ─────────────────────

describe('AC-NEWSAPI-ALERT — quota alert properties on NewsApiQuotaExceeded', () => {
  it('throws NewsApiQuotaExceeded with shouldAlert=true on a 429 response', async () => {
    // The first call succeeds, the second hits quota.
    // The contract: the thrown error carries shouldAlert: true so the
    // scheduler layer can emit the WARN alert.
    const successFixture = loadFixture('newsapi-success.json');
    const mockFetch = vi.fn()
      .mockResolvedValueOnce(makeFetchResponse(successFixture, 200))
      .mockResolvedValueOnce(
        makeFetchResponse({ message: 'rateLimited' }, 429, { 'x-api-key-limit': '100' })
      );
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    // First call — succeeds
    await fetchBatch(since);

    // Second call — hits quota
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    // The error must carry shouldAlert: true so the operator alert can fire
    expect((caughtError as NewsApiQuotaExceeded).shouldAlert).toBe(true);
  });

  it('NewsApiQuotaExceeded includes the daily limit value from the response header', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ message: 'rateLimited' }, 429, { 'x-api-key-limit': '100' })
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    // dailyLimit must be parsed from X-Api-Key-Limit header
    expect((caughtError as NewsApiQuotaExceeded).dailyLimit).toBe(100);
  });

  // Finding 1: hard-stop at >=95% usage
  it('throws NewsApiQuotaExceeded with hardStop=true when API indicates >=95% daily quota used', async () => {
    // 95 used out of 100 limit = 95% — must trigger hardStop
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(
        { message: 'rateLimited', code: 'rateLimited' },
        429,
        { 'x-api-key-limit': '100', 'x-api-key-requests': '95' }
      )
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    expect((caughtError as NewsApiQuotaExceeded).hardStop).toBe(true);
  });

  it('throws NewsApiQuotaExceeded with hardStop=false and shouldAlert=true at exactly 80% daily quota used', async () => {
    // 80 used out of 100 limit = 80% — soft alert, no hard stop
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(
        { message: 'rateLimited', code: 'rateLimited' },
        429,
        { 'x-api-key-limit': '100', 'x-api-key-requests': '80' }
      )
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }
    expect(caughtError).toBeInstanceOf(NewsApiQuotaExceeded);
    expect((caughtError as NewsApiQuotaExceeded).hardStop).toBe(false);
    expect((caughtError as NewsApiQuotaExceeded).shouldAlert).toBe(true);
  });
});

// ─── Live smoke test (gated on NEWSAPI_KEY) ───────────────────────────────────

describe('Live smoke test — real NewsAPI HTTP call', () => {
  // Live integration probe — gated on SKIP_LIVE_SMOKE=1 to support environments with
  // corporate TLS interception (UNABLE_TO_GET_ISSUER_CERT_LOCALLY). To re-enable: install
  // the corp CA bundle and set NODE_EXTRA_CA_CERTS=<path/to/ca.pem>, then unset SKIP_LIVE_SMOKE.
  it.skipIf(!process.env.NEWSAPI_KEY || process.env.SKIP_LIVE_SMOKE === '1')(
    'live: fetches real articles from newsapi.org',
    async () => {
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000); // 48h window for reliability
      const result = await fetchBatch(since);

      expect(Array.isArray(result.items)).toBe(true);
      expect(result.items.length).toBeGreaterThanOrEqual(1);
      const first = result.items[0]!;
      expect(typeof first.url).toBe('string');
      expect(typeof first.title).toBe('string');
      expect(first.rawSource).toBe('newsapi');
      expect(first.publishedAt).toBeInstanceOf(Date);
    },
    30_000 // 30s timeout for live HTTP
  );
});
