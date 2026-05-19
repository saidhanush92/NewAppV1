/**
 * Unit tests for ingestion-scheduler: pauseSource / resumeSource
 *
 * Phase: G7B — frozen seams, module-unit TDD.
 * Tests exercise pauseSource() and resumeSource() through the public API.
 * Verifies that paused sources are skipped on the next batch run.
 *
 * AC covered: AC-10 (state ownership: ingest_runs)
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Module reset for state isolation ─────────────────────────────────────────
async function freshModuleSetup() {
  vi.resetModules();
  const { runScheduledBatch, pauseSource, resumeSource } = await import('@server/ingestion/scheduler');
  return { runScheduledBatch, pauseSource, resumeSource };
}

// ── Public API (frozen seam) ─────────────────────────────────────────────────
import {
  runScheduledBatch,
  pauseSource,
  resumeSource,
  type BatchResult,
} from '@server/ingestion/scheduler';

// ── Mocked integration points ────────────────────────────────────────────────
vi.mock('@server/ingestion/adapters/newsapi', () => ({
  fetchBatch: vi.fn(),
}));
vi.mock('@server/ingestion/adapters/gdelt', () => ({
  fetchBatch: vi.fn(),
}));
vi.mock('@server/ingestion/adapters/rss', () => ({
  fetchBatch: vi.fn(),
}));
vi.mock('@server/dedup', () => ({
  dedupByUrl: vi.fn(),
  dedupByTrgm: vi.fn(),
  mergeSources: vi.fn(),
}));
vi.mock('@server/summarizer', () => ({
  summarizeArticle: vi.fn(),
  SummarizerCostCapHit: class extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'SummarizerCostCapHit';
    }
  },
  SummarizerRetryExhausted: class extends Error {
    constructor(msg: string) {
      super(msg);
      this.name = 'SummarizerRetryExhausted';
    }
  },
}));
vi.mock('@server/cost-monitor', () => ({
  checkBudget: vi.fn(),
  recordSpend: vi.fn(),
}));
vi.mock('@server/lib/email', () => ({
  sendAlert: vi.fn(),
}));

import { fetchBatch as fetchNewsApi } from '@server/ingestion/adapters/newsapi';
import { fetchBatch as fetchGdelt } from '@server/ingestion/adapters/gdelt';
import { fetchBatch as fetchRss } from '@server/ingestion/adapters/rss';
import { dedupByUrl, dedupByTrgm } from '@server/dedup';
import { summarizeArticle, SummarizerCostCapHit, SummarizerRetryExhausted } from '@server/summarizer';
import { checkBudget, recordSpend } from '@server/cost-monitor';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeArticles(count: number, src: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${src}-${i}`,
    url: `https://${src}.example.com/${i}`,
    title: `${src} ${i}`,
    publishedAt: new Date().toISOString(),
    source: src,
  }));
}

// ── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
  (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
  (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
  (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
  (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });
});

afterEach(async () => {
  // Ensure all sources are resumed between tests to avoid state leakage
  await resumeSource('newsapi');
  await resumeSource('gdelt');
  await resumeSource('rss');
  vi.clearAllMocks();
});

// ── pauseSource: skips the paused source on next batch ───────────────────────

describe('pauseSource — paused source is skipped on next batch run', () => {
  it('does not call fetchBatch for newsapi after pauseSource("newsapi")', async () => {
    await pauseSource('newsapi');
    vi.clearAllMocks();

    await runScheduledBatch('cron');

    expect(fetchNewsApi).not.toHaveBeenCalled();
  });

  it('does not call fetchBatch for gdelt after pauseSource("gdelt")', async () => {
    await pauseSource('gdelt');
    vi.clearAllMocks();

    await runScheduledBatch('cron');

    expect(fetchGdelt).not.toHaveBeenCalled();
  });

  it('does not call fetchBatch for rss after pauseSource("rss")', async () => {
    await pauseSource('rss');
    vi.clearAllMocks();

    await runScheduledBatch('cron');

    expect(fetchRss).not.toHaveBeenCalled();
  });

  it('still calls the other two sources when only one source is paused', async () => {
    await pauseSource('newsapi');
    vi.clearAllMocks();
    // Reset remaining mocks after clearAllMocks
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    await runScheduledBatch('cron');

    expect(fetchGdelt).toHaveBeenCalledTimes(1);
    expect(fetchRss).toHaveBeenCalledTimes(1);
  });

  it('returns a BatchResult that lists paused source in sourcesSkipped', async () => {
    await pauseSource('newsapi');
    vi.clearAllMocks();
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.sourcesSkipped).toContain('newsapi');
  });
});

// ── resumeSource: re-enables a paused source ─────────────────────────────────

describe('resumeSource — resumed source is called again on next batch run', () => {
  it('calls fetchBatch for newsapi again after resumeSource("newsapi")', async () => {
    await pauseSource('newsapi');
    await resumeSource('newsapi');
    vi.clearAllMocks();
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    await runScheduledBatch('cron');

    expect(fetchNewsApi).toHaveBeenCalledTimes(1);
  });

  it('does not list a resumed source in sourcesSkipped', async () => {
    await pauseSource('gdelt');
    await resumeSource('gdelt');
    vi.clearAllMocks();
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.sourcesSkipped ?? []).not.toContain('gdelt');
  });

  it('resuming a source that was never paused does not cause an error', async () => {
    await expect(resumeSource('rss')).resolves.not.toThrow();
  });

  it('pausing a source twice and resuming once keeps the source active', async () => {
    await pauseSource('newsapi');
    await pauseSource('newsapi'); // idempotent
    await resumeSource('newsapi');
    vi.clearAllMocks();
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    await runScheduledBatch('cron');

    expect(fetchNewsApi).toHaveBeenCalledTimes(1);
  });
});

// ── Pause updates ingest_runs state ─────────────────────────────────────────

describe('AC-10 — state: pauseSource/resumeSource update ingest_runs state', () => {
  it('pauseSource returns a result indicating the source is now paused', async () => {
    const result = await pauseSource('newsapi');
    expect(result).toMatchObject({ source: 'newsapi', paused: true });
  });

  it('resumeSource returns a result indicating the source is now active', async () => {
    await pauseSource('newsapi');
    const result = await resumeSource('newsapi');
    expect(result).toMatchObject({ source: 'newsapi', paused: false });
  });
});
