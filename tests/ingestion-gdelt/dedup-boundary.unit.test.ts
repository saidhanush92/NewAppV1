/**
 * Unit tests for ingestion-gdelt: dedup boundary (contract://dedup-input)
 *
 * Phase: G7B — module-unit RED phase.
 *
 * These tests verify that ingestion-gdelt correctly invokes the dedup
 * integration_point (contract://dedup-input) for each article that passes
 * normalization and staleness filtering.
 *
 * Mocking policy:
 *   - HTTP mocked via vi.stubGlobal('fetch')
 *   - dedup module mocked via vi.mock('@server/dedup/index') — boundary mock only
 *   - Do NOT mock the module under test (ingestion-gdelt)
 *
 * The dedup contract (dedup-input.yaml) declares:
 *   dedupByUrl(article: NormalizedArticle): Promise<DedupResult>
 *   dedupByTrgm(article: NormalizedArticle, windowHours: number): Promise<DedupResult>
 *
 * AC covered: AC-10, AC-11 (pipeline completeness — dedup is invoked)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Public API — import will FAIL until implementation exists (RED phase).
import { fetchBatch } from '@server/ingestion/adapters/gdelt';

// ─── Mock the dedup integration_point (contract://dedup-input) ───────────────
import * as dedupModule from '@server/dedup/index';

vi.mock('@server/dedup/index', () => ({
  dedupByUrl: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  dedupByTrgm: vi.fn().mockResolvedValue({ isDuplicate: false, canonicalId: null }),
  mergeSources: vi.fn().mockResolvedValue(undefined),
}));

// ─── Helper ──────────────────────────────────────────────────────────────────

function makeFetchResponse(body: unknown, status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (_key: string) => null },
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  } as unknown as Response;
}

function makeGdeltFixtureWith2Articles(): unknown {
  const recentSeendate = new Date(Date.now() - 30 * 60 * 1000)
    .toISOString()
    .replace(/-/g, '')
    .replace(/:/g, '')
    .replace(/\.\d{3}/, '');

  return {
    articles: [
      {
        url: 'https://reuters.com/tech/article-a/',
        url_mobile: '',
        title: 'Reuters Article A',
        seendate: recentSeendate,
        socialimage: '',
        domain: 'reuters.com',
        language: 'English',
        sourcecountry: 'United States',
      },
      {
        url: 'https://bbc.com/news/article-b/',
        url_mobile: '',
        title: 'BBC Article B',
        seendate: recentSeendate,
        socialimage: '',
        domain: 'bbc.com',
        language: 'English',
        sourcecountry: 'United Kingdom',
      },
    ],
  };
}

// ─── Shared setup ─────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.mocked(dedupModule.dedupByUrl).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  vi.mocked(dedupModule.mergeSources).mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ─── Dedup boundary: dedupByUrl is called per article ────────────────────────

describe('AC-11 — fetchBatch invokes dedup boundary for each normalized article', () => {
  it('calls dedupByUrl once for each valid article in the batch', async () => {
    const fixture = makeGdeltFixtureWith2Articles();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    // 2 valid articles → dedupByUrl must be called exactly 2 times
    expect(vi.mocked(dedupModule.dedupByUrl)).toHaveBeenCalledTimes(2);
  });

  it('passes the normalized article to dedupByUrl with the correct url field', async () => {
    const fixture = makeGdeltFixtureWith2Articles();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    const firstCallArg = vi.mocked(dedupModule.dedupByUrl).mock.calls[0]![0];
    expect(typeof firstCallArg.url).toBe('string');
    expect(firstCallArg.url.length).toBeGreaterThan(0);
  });

  it('does not call dedupByUrl when the GDELT batch contains no valid articles', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      makeFetchResponse({ articles: [] }, 200)
    ));

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    expect(vi.mocked(dedupModule.dedupByUrl)).not.toHaveBeenCalled();
  });
});

// ─── Dedup boundary: duplicate articles are excluded from the return value ────

describe('AC-11 — fetchBatch excludes articles that dedupByUrl marks as duplicate', () => {
  it('returns only 1 article when dedupByUrl marks the second article as a duplicate', async () => {
    const fixture = makeGdeltFixtureWith2Articles();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    // First call: not a duplicate; second call: duplicate
    vi.mocked(dedupModule.dedupByUrl)
      .mockResolvedValueOnce({ isDuplicate: false, canonicalId: null })
      .mockResolvedValueOnce({ isDuplicate: true, canonicalId: 'existing-canonical-id' });

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    // Only the non-duplicate article should be returned
    expect(result.length).toBe(1);
    expect(result[0]!.title).toBe('Reuters Article A');
  });

  it('calls mergeSources for an article that dedupByUrl marks as a duplicate', async () => {
    const fixture = makeGdeltFixtureWith2Articles();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    vi.mocked(dedupModule.dedupByUrl)
      .mockResolvedValueOnce({ isDuplicate: false, canonicalId: null })
      .mockResolvedValueOnce({ isDuplicate: true, canonicalId: 'existing-canonical-id' });

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    await fetchBatch(since);

    // mergeSources must be called to record the duplicate source
    expect(vi.mocked(dedupModule.mergeSources)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(dedupModule.mergeSources)).toHaveBeenCalledWith(
      'existing-canonical-id',
      expect.any(String)
    );
  });

  it('returns an empty array when dedupByUrl marks all articles as duplicates', async () => {
    const fixture = makeGdeltFixtureWith2Articles();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(makeFetchResponse(fixture, 200)));

    vi.mocked(dedupModule.dedupByUrl)
      .mockResolvedValue({ isDuplicate: true, canonicalId: 'existing-id' });

    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const result = await fetchBatch(since);

    expect(result).toEqual([]);
  });
});
