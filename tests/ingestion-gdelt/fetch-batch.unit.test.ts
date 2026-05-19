/**
 * Unit tests for ingestion-gdelt: fetchBatch()
 *
 * Phase: G7B — module-unit RED phase.
 * HTTP is mocked via vi.stubGlobal('fetch') / vi.fn() for offline CI safety.
 * The dedup integration point (contract://dedup-input) is mocked with vi.fn()
 * per the G7B mocking policy — do NOT cross the dedup seam boundary.
 *
 * GDELT DOC API endpoint: https://api.gdeltproject.org/api/v1/search/
 * Response shape: { articles: GdeltArticle[] }
 *
 * Public API under test (from module spec):
 *   fetchBatch(since: Date): Promise<RawArticle[]>
 *
 * Errors declared in module spec:
 *   GdeltHttpError      — HTTP 4xx/5xx / network failure
 *   SchemaValidationFailed — malformed top-level response (no articles array)
 *
 * Mocking policy (dispatch input §Mocking):
 *   - Mock external HTTP via vi.stubGlobal('fetch') — no real network calls
 *   - Mock dedup boundary (contract://dedup-input) via vi.mock at module level
 *   - Do NOT mock the module under test itself
 *
 * AC covered: AC-10, AC-11, AC-12, AC-13
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

// Public API — module stub exports {} so these imports WILL FAIL (RED phase).
import { fetchBatch, GdeltHttpError, SchemaValidationFailed } from '@server/ingestion/adapters/gdelt';

// ─── Mock the dedup integration_point (contract://dedup-input) ───────────────
// We mock only the boundary — not the module under test.
vi.mock('@server/dedup/index', () => ({
  dedupByUrl: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  dedupByTrgm: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  mergeSources: vi.fn().mockResolvedValue(undefined),
}));

// ─── Fixture helpers ─────────────────────────────────────────────────────────

function loadFixture(name: string): unknown {
  const raw = readFileSync(join(__dirname, 'fixtures', name), 'utf-8');
  return JSON.parse(raw);
}

function makeFetchResponse(
  body: unknown,
  status: number,
  headers: Record<string, string> = {}
): Response {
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

// ─── Shared setup ─────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── AC-10 + AC-11: Happy-path fetchBatch returns normalized articles ─────────

describe('AC-10 + AC-11 — fetchBatch happy path: scheduled ingestion returns normalized articles', () => {
  it('returns a non-empty array when the GDELT API responds with valid articles', async () => {
    const fixture = loadFixture('gdelt-success.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(Array.isArray(result)).toBe(true);
    expect(result.length).toBeGreaterThan(0);
  });

  it('each returned article contains required fields: url, title, source, publishedAt, rawSource', async () => {
    const fixture = loadFixture('gdelt-success.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    for (const article of result) {
      expect(typeof article.url).toBe('string');
      expect(article.url.length).toBeGreaterThan(0);
      expect(typeof article.title).toBe('string');
      expect(article.title.length).toBeGreaterThan(0);
      expect(typeof article.source).toBe('string');
      expect(article.publishedAt).toBeInstanceOf(Date);
      expect(article.rawSource).toBe('gdelt');
    }
  });

  it('includes the since timestamp in the GDELT API request URL as a startdatetime parameter', async () => {
    const fixture = loadFixture('gdelt-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date('2026-05-17T06:00:00Z');
    await fetchBatch(since);

    const calledUrl: string = mockFetch.mock.calls[0]![0] as string;
    // The since date must be reflected in the GDELT request URL with startdatetime parameter
    expect(calledUrl).toMatch(/[?&]startdatetime=20260517/i);
  });

  it('targets the gdeltproject.org API domain for requests', async () => {
    const fixture = loadFixture('gdelt-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    const calledUrl: string = mockFetch.mock.calls[0]![0] as string;
    expect(calledUrl).toMatch(/gdeltproject\.org/);
  });
});

// ─── AC-11: Schema validation — articles missing required fields are rejected ──

describe('AC-11 — fetchBatch per-article schema validation: invalid articles dropped without halting batch', () => {
  it('returns only the 1 valid article when the batch contains articles missing url', async () => {
    const fixture = loadFixture('gdelt-missing-fields.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    // Fixture has 1 valid article and 2 with missing/empty url
    expect(result.length).toBe(1);
    expect(result[0]!.title).toBe('Valid Article With All Fields');
  });
});

// ─── AC-12: Articles older than 7 days are dropped ───────────────────────────

describe('AC-12 — fetchBatch drops articles older than 7 days', () => {
  it('excludes stale articles and includes recent articles in the returned batch', async () => {
    const staleDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const recentDate = new Date(Date.now() - 1 * 60 * 60 * 1000);

    // GDELT seendate format: YYYYMMDDTHHMMSSZ
    function toGdeltDate(d: Date): string {
      return d.toISOString()
        .replace(/-/g, '')
        .replace(/:/g, '')
        .replace(/\.\d{3}/, '');
    }

    const fixture = {
      articles: [
        {
          url: 'https://reuters.com/recent-story/',
          url_mobile: '',
          title: 'Recent GDELT Story',
          seendate: toGdeltDate(recentDate),
          socialimage: '',
          domain: 'reuters.com',
          language: 'English',
          sourcecountry: 'United States',
        },
        {
          url: 'https://oldsite.com/stale-story/',
          url_mobile: '',
          title: 'Stale GDELT Story From 8 Days Ago',
          seendate: toGdeltDate(staleDate),
          socialimage: '',
          domain: 'oldsite.com',
          language: 'English',
          sourcecountry: 'United States',
        },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    const titles = result.map((a) => a.title);
    expect(titles).toContain('Recent GDELT Story');
    expect(titles).not.toContain('Stale GDELT Story From 8 Days Ago');
  });

  it('returns an empty array (not an error) when all articles are older than 7 days', async () => {
    const staleDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    const staleSeendate = staleDate.toISOString()
      .replace(/-/g, '')
      .replace(/:/g, '')
      .replace(/\.\d{3}/, '');

    const fixture = {
      articles: [
        {
          url: 'https://oldsite.com/stale-a/',
          url_mobile: '',
          title: 'Stale A',
          seendate: staleSeendate,
          socialimage: '',
          domain: 'oldsite.com',
          language: 'English',
          sourcecountry: 'United States',
        },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    // Must not throw — must return empty array
    const result = await fetchBatch(since);

    expect(result).toEqual([]);
  });
});

// ─── AC-13: Per-article failures do not halt the batch ───────────────────────

describe('AC-13 — fetchBatch per-article ingestion failures do not halt the batch', () => {
  it('returns 2 valid articles and skips 1 malformed one in a 3-article batch', async () => {
    const recentSeendate = new Date(Date.now() - 1 * 60 * 60 * 1000)
      .toISOString()
      .replace(/-/g, '')
      .replace(/:/g, '')
      .replace(/\.\d{3}/, '');

    const fixture = {
      articles: [
        {
          url: 'https://reuters.com/good-1/',
          url_mobile: '',
          title: 'Good GDELT Article 1',
          seendate: recentSeendate,
          socialimage: '',
          domain: 'reuters.com',
          language: 'English',
          sourcecountry: 'United States',
        },
        {
          // Missing url — should be dropped, not throw
          url: null,
          url_mobile: '',
          title: 'Bad Article Missing URL',
          seendate: recentSeendate,
          socialimage: '',
          domain: 'bad.com',
          language: 'English',
          sourcecountry: 'United States',
        },
        {
          url: 'https://bbc.com/good-2/',
          url_mobile: '',
          title: 'Good GDELT Article 2',
          seendate: recentSeendate,
          socialimage: '',
          domain: 'bbc.com',
          language: 'English',
          sourcecountry: 'United Kingdom',
        },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    const titles = result.map((a) => a.title);
    expect(titles).toContain('Good GDELT Article 1');
    expect(titles).toContain('Good GDELT Article 2');
    expect(titles).not.toContain('Bad Article Missing URL');
    expect(result.length).toBe(2);
  });

  it('returns an empty array and does not throw when all 3 articles in the batch fail parsing', async () => {
    const fixture = {
      articles: [
        { url: null, url_mobile: '', title: 'No URL', seendate: '20260517T080000Z', domain: 'a.com', language: 'English', sourcecountry: 'US' },
        { url: '', url_mobile: '', title: 'Empty URL', seendate: '20260517T081500Z', domain: 'b.com', language: 'English', sourcecountry: 'US' },
        { url: 'https://c.com/article/', url_mobile: '', title: null, seendate: '20260517T090000Z', domain: 'c.com', language: 'English', sourcecountry: 'US' },
      ],
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(result).toEqual([]);
  });
});

// ─── Empty response ───────────────────────────────────────────────────────────

describe('fetchBatch empty response handling — 200 with articles=[]', () => {
  it('returns an empty array and does not throw when GDELT returns no articles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ articles: [] }, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(result).toEqual([]);
  });
});

// ─── HTTP error handling → GdeltHttpError ────────────────────────────────────

describe('fetchBatch HTTP error handling — throws GdeltHttpError on 5xx', () => {
  it('throws GdeltHttpError when the GDELT API returns 500', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ error: 'Internal Server Error' }, 500)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(GdeltHttpError);
  });

  it('preserves the HTTP status code on the thrown GdeltHttpError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ error: 'Internal Server Error' }, 500)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(GdeltHttpError);
    expect((caughtError as GdeltHttpError).statusHint).toBe(500);
  });

  it('throws GdeltHttpError when the GDELT API returns 503', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ error: 'Service Unavailable' }, 503)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(GdeltHttpError);
  });

  it('throws GdeltHttpError when the GDELT API returns 429 (rate limited)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ error: 'Too Many Requests' }, 429)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(GdeltHttpError);
  });

  it('throws GdeltHttpError when the GDELT API returns 404 (not found)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ error: 'Not Found' }, 404)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(GdeltHttpError);
  });
});

// ─── Network-level fetch rejection → GdeltHttpError ──────────────────────────

describe('fetchBatch network error handling — throws GdeltHttpError on fetch() rejection', () => {
  it('throws GdeltHttpError when fetch rejects with TypeError (network failure)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(GdeltHttpError);
  });

  it('does not surface a bare TypeError — wraps it in GdeltHttpError', async () => {
    const networkError = new TypeError('Failed to fetch');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(networkError));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    let caughtError: unknown;
    try {
      await fetchBatch(since);
    } catch (err) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(GdeltHttpError);
    // The raw TypeError must not propagate unwrapped
    expect(caughtError).not.toBeInstanceOf(TypeError);
  });
});

// ─── Schema mismatch → SchemaValidationFailed ────────────────────────────────

describe('fetchBatch schema validation — throws SchemaValidationFailed on malformed response', () => {
  it('throws SchemaValidationFailed when the GDELT response is missing the articles array entirely', async () => {
    const fixture = loadFixture('gdelt-schema-mismatch.json');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse(fixture, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });

  it('throws SchemaValidationFailed when response.json() rejects with SyntaxError (non-JSON body)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (_key: string) => null },
      json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON')),
      text: () => Promise.resolve('<html>error</html>'),
    } as unknown as Response));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });

  it('throws SchemaValidationFailed when articles field is not an array (is a string)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ articles: 'not-an-array' }, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await expect(fetchBatch(since)).rejects.toThrow(SchemaValidationFailed);
  });
});

// ─── Single fetchBatch call issues exactly one HTTP request ──────────────────

describe('AC-10 — fetchBatch issues exactly one HTTP request per invocation', () => {
  it('calls fetch exactly once per fetchBatch call', async () => {
    const fixture = loadFixture('gdelt-success.json');
    const mockFetch = vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200));
    vi.stubGlobal('fetch', mockFetch);

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

// ─── Live smoke test (gated on GDELT_ENABLED) ─────────────────────────────────

describe('Live smoke test — real GDELT HTTP call', () => {
  it.skipIf(!process.env.GDELT_LIVE_SMOKE)(
    'live: fetches real articles from the GDELT DOC API',
    async () => {
      const since = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2h window
      const result = await fetchBatch(since);

      expect(Array.isArray(result)).toBe(true);
      // GDELT DOC API may return 0 results for short windows — only validate shape
      if (result.length > 0) {
        const first = result[0]!;
        expect(typeof first.url).toBe('string');
        expect(typeof first.title).toBe('string');
        expect(first.rawSource).toBe('gdelt');
        expect(first.publishedAt).toBeInstanceOf(Date);
      }
    },
    30_000 // 30s timeout for live HTTP
  );
});
