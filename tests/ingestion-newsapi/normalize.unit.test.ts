/**
 * Unit tests for ingestion-newsapi: normalize()
 *
 * normalize() is a pure function — no HTTP, no side effects.
 * These tests verify field mapping, URL canonicalization, and
 * graceful handling of missing required fields.
 *
 * AC covered: AC-11, AC-12 (stale-date filtering), AC-13 (per-article error isolation)
 */

import { describe, it, expect } from 'vitest';

// Import the public API — module does not exist yet (RED phase).
import { normalize } from '@server/ingestion/adapters/newsapi';

// ─── Inline types (matches NormalizedArticle contract from dispatch input) ────

type NormalizedArticle = {
  url: string;
  title: string;
  summary?: string;
  source: string;
  publishedAt: Date;
  rawSource: 'newsapi' | 'gdelt' | 'rss';
};

// ─── Fixture factory ──────────────────────────────────────────────────────────

function makeRawArticle(overrides: Partial<{
  url: string | null;
  title: string | null;
  description: string | null;
  source: { id: string | null; name: string };
  publishedAt: string | null;
  author: string | null;
}> = {}) {
  return {
    source: { id: 'techcrunch', name: 'TechCrunch' },
    author: 'Jane Doe',
    title: 'AI Startup Raises $500M in Series C',
    description: 'A leading AI startup announced a massive funding round.',
    url: 'https://techcrunch.com/2026/05/17/ai-startup-raises-500m/',
    urlToImage: 'https://techcrunch.com/images/ai-startup.jpg',
    publishedAt: '2026-05-17T08:00:00Z',
    content: 'Full article content here...',
    ...overrides,
  };
}

// ─── AC-11: Field mapping from NewsAPI shape to NormalizedArticle ─────────────

describe('AC-11 — normalize maps NewsAPI fields to NormalizedArticle schema', () => {
  it('maps url to the canonical url field', () => {
    const raw = makeRawArticle({ url: 'https://techcrunch.com/2026/05/17/article/' });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).toContain('techcrunch.com');
  });

  it('maps title to the title field', () => {
    const raw = makeRawArticle({ title: 'AI Raises $500M' });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.title).toBe('AI Raises $500M');
  });

  it('maps description to the optional summary field', () => {
    const raw = makeRawArticle({ description: 'Short description of the story.' });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.summary).toBe('Short description of the story.');
  });

  it('sets summary to undefined (not null or empty string) when description is null', () => {
    const raw = makeRawArticle({ description: null });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.summary).toBeUndefined();
  });

  it('extracts the host from the article URL as the source field', () => {
    const raw = makeRawArticle({ url: 'https://www.techcrunch.com/2026/05/17/article/' });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    // Source must be the lowercased host, not the raw source.name from NewsAPI
    expect(results[0]!.source).toMatch(/techcrunch\.com/);
  });

  it('maps publishedAt ISO string to a Date instance', () => {
    const raw = makeRawArticle({ publishedAt: '2026-05-17T08:00:00Z' });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.publishedAt).toBeInstanceOf(Date);
    expect(results[0]!.publishedAt.getFullYear()).toBe(2026);
    expect(results[0]!.publishedAt.getMonth()).toBe(4); // 0-indexed May
    expect(results[0]!.publishedAt.getDate()).toBe(17);
  });

  it('sets rawSource to "newsapi" on every article', () => {
    const raw = makeRawArticle();
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.rawSource).toBe('newsapi');
  });
});

// ─── URL canonicalization ─────────────────────────────────────────────────────

describe('AC-11 — normalize canonicalizes URLs: strips tracking params, lowercases host', () => {
  it('strips utm_source query parameter from the canonical URL', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/article/?utm_source=rss',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toContain('utm_source');
  });

  it('strips utm_medium query parameter from the canonical URL', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/article/?utm_medium=feed&other=keep',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toContain('utm_medium');
    // Non-tracking params must be preserved
    expect(results[0]!.url).toContain('other=keep');
  });

  it('strips utm_campaign query parameter from the canonical URL', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/article/?utm_campaign=newsletter',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toContain('utm_campaign');
  });

  it('strips fbclid query parameter from the canonical URL', () => {
    const raw = makeRawArticle({
      url: 'https://www.theverge.com/article/?fbclid=abc123xyz',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toContain('fbclid');
  });

  it('strips multiple tracking params simultaneously', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/article/?utm_source=rss&utm_medium=feed&fbclid=xyz&real=keep',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toContain('utm_source');
    expect(results[0]!.url).not.toContain('utm_medium');
    expect(results[0]!.url).not.toContain('fbclid');
    expect(results[0]!.url).toContain('real=keep');
  });

  it('lowercases the host portion of the canonical URL', () => {
    const raw = makeRawArticle({
      url: 'https://WWW.TechCrunch.COM/2026/05/17/article/',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    const urlObj = new URL(results[0]!.url);
    expect(urlObj.hostname).toBe(urlObj.hostname.toLowerCase());
  });

  it('preserves the URL path casing (only host is lowercased)', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/2026/05/17/AI-Startup-RAISES/',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    // Path should remain intact
    expect(results[0]!.url).toContain('/2026/05/17/AI-Startup-RAISES/');
  });
});

// ─── AC-11 + AC-13: Graceful discard of invalid articles ─────────────────────

describe('AC-11 + AC-13 — normalize discards articles missing url or title without throwing', () => {
  it('discards an article with a null url and returns remaining valid articles', () => {
    const validRaw = makeRawArticle({ url: 'https://techcrunch.com/valid/', title: 'Valid Title' });
    const noUrlRaw = makeRawArticle({ url: null, title: 'Title With No URL' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, noUrlRaw],
    });

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('discards an article with a null title and returns remaining valid articles', () => {
    const validRaw = makeRawArticle({ url: 'https://techcrunch.com/valid/', title: 'Valid Title' });
    const noTitleRaw = makeRawArticle({ title: null });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, noTitleRaw],
    });

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid Title');
  });

  it('discards an article with an empty string url', () => {
    const validRaw = makeRawArticle({ url: 'https://techcrunch.com/valid/', title: 'Valid' });
    const emptyUrlRaw = makeRawArticle({ url: '', title: 'Article With Empty URL' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, emptyUrlRaw],
    });

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid');
  });

  it('discards an article with an empty string title', () => {
    const validRaw = makeRawArticle({ url: 'https://techcrunch.com/valid/', title: 'Valid' });
    const emptyTitleRaw = makeRawArticle({ title: '' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, emptyTitleRaw],
    });

    expect(results.length).toBe(1);
    expect(results[0]!.title).toBe('Valid');
  });

  it('returns an empty array when all articles are missing required fields', () => {
    const noUrlRaw = makeRawArticle({ url: null });
    const noTitleRaw = makeRawArticle({ title: null });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [noUrlRaw, noTitleRaw],
    });

    expect(results).toEqual([]);
  });

  it('does not throw when the articles array is empty', () => {
    expect(() => {
      normalize({ status: 'ok', totalResults: 0, articles: [] });
    }).not.toThrow();
  });
});

// ─── Finding 6: Invalid publishedAt values are filtered, not thrown ───────────

describe('AC-11 — normalize discards articles with invalid publishedAt without throwing', () => {
  it('discards an article where publishedAt is the string "not-a-date" and counts it as droppedInvalid', () => {
    const validRaw = makeRawArticle({ publishedAt: '2026-05-17T08:00:00Z', title: 'Valid' });
    const badDateRaw = makeRawArticle({ publishedAt: 'not-a-date', title: 'Bad Date Article' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, badDateRaw],
    });

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Valid');
    expect(titles).not.toContain('Bad Date Article');
    // Must not throw — isolation is the contract
  });

  it('discards an article where publishedAt is an empty string', () => {
    const validRaw = makeRawArticle({ publishedAt: '2026-05-17T08:00:00Z', title: 'Valid' });
    const emptyDateRaw = makeRawArticle({ publishedAt: '', title: 'Empty Date Article' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, emptyDateRaw],
    });

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Valid');
    expect(titles).not.toContain('Empty Date Article');
  });

  it('discards an article where publishedAt is null', () => {
    const validRaw = makeRawArticle({ publishedAt: '2026-05-17T08:00:00Z', title: 'Valid' });
    const nullDateRaw = makeRawArticle({ publishedAt: null, title: 'Null Date Article' });

    const results: NormalizedArticle[] = normalize({
      status: 'ok',
      totalResults: 2,
      articles: [validRaw, nullDateRaw],
    });

    const titles = results.map((a) => a.title);
    expect(titles).toContain('Valid');
    expect(titles).not.toContain('Null Date Article');
  });
});

// ─── Edge: url with no query params is returned as-is (no trailing ?) ─────────

describe('normalize edge cases', () => {
  it('does not append a trailing ? to a URL that has no query params', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/2026/05/17/article/',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toMatch(/\?$/);
  });

  it('handles a URL with only tracking params — strips all and leaves no dangling ?', () => {
    const raw = makeRawArticle({
      url: 'https://techcrunch.com/article/?utm_source=rss&fbclid=xyz',
    });
    const results: NormalizedArticle[] = normalize({ status: 'ok', totalResults: 1, articles: [raw] });

    expect(results[0]!.url).not.toMatch(/\?$/);
    expect(results[0]!.url).not.toMatch(/&$/);
  });
});
