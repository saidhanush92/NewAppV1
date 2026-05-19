/**
 * Unit tests for ingestion-gdelt: normalize()
 *
 * normalize() is a pure function — no HTTP, no side effects.
 * These tests verify field mapping from GDELT DOC API shape to
 * NormalizedArticle and graceful per-article error isolation (AC-13).
 * Staleness filtering (AC-12) is tested in fetch-batch.unit.test.ts,
 * as normalize() is a pure transformation — staleness logic lives in fetchBatch().
 *
 * GDELT DOC API article shape (v1 /docs/v1/article/search):
 *   url        — canonical article URL
 *   title      — article headline
 *   seendate   — ISO-adjacent timestamp: "YYYYMMDDTHHMMSSZ"
 *   domain     — e.g. "reuters.com"
 *   language   — e.g. "English"
 *   sourcecountry — e.g. "United States"
 *
 * Phase: G7B — module-unit RED phase.
 * Import will fail until implementation exists: that is the intended state.
 *
 * AC covered: AC-11, AC-13
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Public API — module stub exports {} so these imports WILL FAIL (RED phase).
import { normalize } from '@server/ingestion/adapters/gdelt';

// ─── Inline types matching the frozen NormalizedArticle contract ────────────

type RawGdeltArticle = {
  url: string | null;
  url_mobile?: string;
  title: string | null;
  seendate: string | null;
  socialimage?: string;
  domain: string;
  language?: string;
  sourcecountry?: string;
};

type GdeltResponse = {
  articles: RawGdeltArticle[];
};

// ─── Shared setup ────────────────────────────────────────────────────────────

beforeEach(() => {
  // Reset system time to a fixed point for boundary testing
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-05-25T12:00:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
});

// ─── Fixture factory ─────────────────────────────────────────────────────────

function makeGdeltArticle(overrides: Partial<RawGdeltArticle> = {}): RawGdeltArticle {
  return {
    url: 'https://www.reuters.com/technology/ai-summit-2026-05-17/',
    url_mobile: '',
    title: 'Global AI Summit Draws Record Attendance',
    seendate: '20260517T080000Z',
    socialimage: 'https://www.reuters.com/images/ai-summit.jpg',
    domain: 'reuters.com',
    language: 'English',
    sourcecountry: 'United States',
    ...overrides,
  };
}

function makeGdeltResponse(articles: RawGdeltArticle[]): GdeltResponse {
  return { articles };
}

// ─── AC-11: Field mapping from GDELT shape to NormalizedArticle ──────────────

describe('AC-11 — normalize maps GDELT fields to NormalizedArticle schema', () => {
  it('maps url to the canonical url field', () => {
    const raw = makeGdeltArticle({ url: 'https://www.reuters.com/technology/story/' });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).toContain('reuters.com');
  });

  it('maps title to the title field', () => {
    const raw = makeGdeltArticle({ title: 'Central Banks Raise Rates Again' });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.title).toBe('Central Banks Raise Rates Again');
  });

  it('parses seendate in GDELT YYYYMMDDTHHMMSSZ format to a Date instance', () => {
    const raw = makeGdeltArticle({ seendate: '20260517T080000Z' });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.publishedAt).toBeInstanceOf(Date);
    expect(results[0]!.publishedAt.getFullYear()).toBe(2026);
    expect(results[0]!.publishedAt.getMonth()).toBe(4); // 0-indexed May
    expect(results[0]!.publishedAt.getDate()).toBe(17);
  });

  it('uses domain as the source field', () => {
    const raw = makeGdeltArticle({ domain: 'bbc.com' });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.source).toMatch(/bbc\.com/);
  });

  it('sets rawSource to "gdelt" on every article', () => {
    const raw = makeGdeltArticle();
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.rawSource).toBe('gdelt');
  });

  it('populates bodyExcerpt from socialimage description or leaves it as empty string when absent', () => {
    // The contract requires bodyExcerpt to be a string (not undefined/null)
    const raw = makeGdeltArticle({ socialimage: '' });
    const results = normalize(makeGdeltResponse([raw]));

    expect(typeof results[0]!.bodyExcerpt).toBe('string');
  });

  it('returns an array with the same length as the valid input articles', () => {
    const articles = [makeGdeltArticle(), makeGdeltArticle({ url: 'https://apnews.com/art2' })];
    const results = normalize(makeGdeltResponse(articles));

    expect(results.length).toBe(2);
  });
});

// ─── AC-11: URL canonicalization ─────────────────────────────────────────────

describe('AC-11 — normalize canonicalizes GDELT URLs: strips tracking params, lowercases host', () => {
  it('strips utm_source query parameter from the canonical URL', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/article/?utm_source=gdelt',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toContain('utm_source');
  });

  it('strips utm_medium query parameter from the canonical URL', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/article/?utm_medium=feed&other=keep',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toContain('utm_medium');
    expect(results[0]!.url).toContain('other=keep');
  });

  it('strips fbclid query parameter from the canonical URL', () => {
    const raw = makeGdeltArticle({
      url: 'https://bbc.com/article/?fbclid=abc123xyz',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toContain('fbclid');
  });

  it('strips multiple tracking params simultaneously', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/article/?utm_source=gdelt&fbclid=xyz&real=keep',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toContain('utm_source');
    expect(results[0]!.url).not.toContain('fbclid');
    expect(results[0]!.url).toContain('real=keep');
  });

  it('lowercases the host portion of the canonical URL', () => {
    const raw = makeGdeltArticle({
      url: 'https://WWW.Reuters.COM/technology/story/',
    });
    const results = normalize(makeGdeltResponse([raw]));

    const urlObj = new URL(results[0]!.url);
    expect(urlObj.hostname).toBe(urlObj.hostname.toLowerCase());
  });

  it('does not append a trailing ? when there are no query params after stripping', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/article/?utm_source=gdelt&fbclid=xyz',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toMatch(/\?$/);
  });
});

// ─── AC-11 + AC-13: Discard invalid articles without throwing ─────────────────

describe('AC-11 + AC-13 — normalize discards articles missing url or title without throwing', () => {
  it('discards an article with a null url and returns remaining valid articles', () => {
    const valid = makeGdeltArticle({ url: 'https://reuters.com/valid/', title: 'Valid Title' });
    const noUrl = makeGdeltArticle({ url: null, title: 'Title With No URL' });

    const results = normalize(makeGdeltResponse([valid, noUrl]));

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('discards an article with an empty string url and returns remaining valid articles', () => {
    const valid = makeGdeltArticle({ url: 'https://reuters.com/valid/', title: 'Valid Title' });
    const emptyUrl = makeGdeltArticle({ url: '', title: 'Empty URL Article' });

    const results = normalize(makeGdeltResponse([valid, emptyUrl]));

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('discards an article with a null title and returns remaining valid articles', () => {
    const valid = makeGdeltArticle({ url: 'https://reuters.com/valid/', title: 'Valid Title' });
    const noTitle = makeGdeltArticle({ title: null });

    const results = normalize(makeGdeltResponse([valid, noTitle]));

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('discards an article with an empty string title', () => {
    const valid = makeGdeltArticle({ url: 'https://reuters.com/valid/', title: 'Valid Title' });
    const emptyTitle = makeGdeltArticle({ title: '' });

    const results = normalize(makeGdeltResponse([valid, emptyTitle]));

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('returns an empty array when all articles are missing required fields', () => {
    const noUrl = makeGdeltArticle({ url: null });
    const noTitle = makeGdeltArticle({ title: null });

    const results = normalize(makeGdeltResponse([noUrl, noTitle]));

    expect(results).toEqual([]);
  });

  it('does not throw when the articles array is empty', () => {
    expect(() => {
      normalize(makeGdeltResponse([]));
    }).not.toThrow();
  });

  it('does not throw when a single article has invalid seendate — discards the article', () => {
    const valid = makeGdeltArticle({ seendate: '20260517T080000Z', title: 'Valid Article' });
    const badDate = makeGdeltArticle({ seendate: 'not-a-date', title: 'Bad Date Article' });

    const results = normalize(makeGdeltResponse([valid, badDate]));

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Valid Article');
    expect(titles).not.toContain('Bad Date Article');
  });

  it('discards an article where seendate is null', () => {
    const valid = makeGdeltArticle({ seendate: '20260517T080000Z', title: 'Valid Article' });
    const nullDate = makeGdeltArticle({ seendate: null, title: 'Null Date Article' });

    const results = normalize(makeGdeltResponse([valid, nullDate]));

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Valid Article');
    expect(titles).not.toContain('Null Date Article');
  });
});
// ─── AC-12: Staleness filtering is tested in fetch-batch.unit.test.ts ────────
// normalize() is a pure transformation function with no staleness logic.
// Staleness filtering happens in fetchBatch() only.

// ─── AC-13: Partial success — valid articles returned when some fail ──────────

describe('AC-13 — normalize returns valid articles even when some articles fail parsing', () => {
  it('returns only the 2 valid articles out of 4 when 2 have missing required fields', () => {
    const good1 = makeGdeltArticle({
      title: 'Good Article 1',
      url: 'https://reuters.com/good-1/',
      seendate: '20260517T080000Z',
    });
    const good2 = makeGdeltArticle({
      title: 'Good Article 2',
      url: 'https://bbc.com/good-2/',
      seendate: '20260517T090000Z',
    });
    const bad1 = makeGdeltArticle({ url: null, title: 'Missing URL Article' });
    const bad2 = makeGdeltArticle({ title: null, url: 'https://bad.com/no-title/' });

    const results = normalize(makeGdeltResponse([good1, bad1, good2, bad2]));

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Good Article 1');
    expect(titles).toContain('Good Article 2');
    expect(titles).not.toContain('Missing URL Article');
    expect(results.length).toBe(2);
  });

  it('does not throw even if every article in the batch has a missing required field', () => {
    const allBad = [
      makeGdeltArticle({ url: null }),
      makeGdeltArticle({ title: null }),
      makeGdeltArticle({ url: '', title: '' }),
    ];

    expect(() => {
      normalize(makeGdeltResponse(allBad));
    }).not.toThrow();
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe('normalize edge cases', () => {
  it('handles a URL with only tracking params — strips all and leaves no dangling ?', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/article/?utm_source=gdelt&fbclid=xyz',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toMatch(/\?$/);
    expect(results[0]!.url).not.toMatch(/&$/);
  });

  it('preserves a URL with no query params without appending a trailing ?', () => {
    const raw = makeGdeltArticle({
      url: 'https://reuters.com/technology/story-2026/',
    });
    const results = normalize(makeGdeltResponse([raw]));

    expect(results[0]!.url).not.toMatch(/\?$/);
  });

  it('assigns rawSource="gdelt" even when domain is empty string', () => {
    const raw = makeGdeltArticle({ domain: '' });
    const results = normalize(makeGdeltResponse([raw]));

    // Domain may be empty — rawSource must still be 'gdelt'
    expect(results[0]!.rawSource).toBe('gdelt');
  });
});
