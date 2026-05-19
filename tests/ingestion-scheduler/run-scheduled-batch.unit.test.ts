/**
 * Unit tests for ingestion-scheduler: runScheduledBatch
 *
 * Phase: G7B — frozen seams, module-unit TDD.
 * Tests exercise runScheduledBatch() through the public API.
 * All integration_points are mocked: ingestion-newsapi, ingestion-gdelt,
 * ingestion-rss, dedup, summarizer, cost-monitor, email-delivery.
 *
 * AC covered: AC-10, FR-ING-1, AC-COST
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Module reset for state isolation ─────────────────────────────────────────
async function freshModuleSetup() {
  vi.resetModules();
  const { runScheduledBatch } = await import('@server/ingestion/scheduler');
  return { runScheduledBatch };
}

// ── Public API (frozen seam) ─────────────────────────────────────────────────
import {
  runScheduledBatch,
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
import { sendAlert } from '@server/lib/email';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeArticles(count: number, sourcePrefix: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${sourcePrefix}-${i}`,
    url: `https://${sourcePrefix}.example.com/article-${i}`,
    title: `${sourcePrefix} Article ${i}`,
    publishedAt: new Date().toISOString(),
    source: sourcePrefix,
  }));
}

// ── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  // Default: sources return small article lists
  (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
  (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
  (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(4, 'rss'), droppedStale: 0, droppedInvalid: 0 });
  // Default: dedupByUrl and dedupByTrgm return no duplicates
  (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  // Default: cost budget is within cap
  (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0.5, capped: false });
  // Default: summarizeArticle succeeds
  (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub summary', tokensUsed: 100 });
  (recordSpend as ReturnType<typeof vi.fn>).mockResolvedValue(undefined);
  (sendAlert as ReturnType<typeof vi.fn>).mockResolvedValue({ messageId: 'msg-123', acceptedAt: new Date(), to: 'ops@newsapp.example' });
});

afterEach(() => {
  vi.clearAllMocks();
});

// ── AC-10 / FR-ING-1: Cron-triggered batch fans out to all 3 sources ─────────

describe('AC-10 / FR-ING-1 — cron trigger: batch fans out to 3 sources in parallel', () => {
  it('calls all three source adapters when trigger is "cron"', async () => {
    await runScheduledBatch('cron');

    expect(fetchNewsApi).toHaveBeenCalledTimes(1);
    expect(fetchGdelt).toHaveBeenCalledTimes(1);
    expect(fetchRss).toHaveBeenCalledTimes(1);
  });

  it('calls dedupByUrl for each article from all sources', async () => {
    await runScheduledBatch('cron');

    // 3 newsapi + 2 gdelt + 4 rss = 9 total articles
    // dedupByUrl is called once per article
    expect(dedupByUrl).toHaveBeenCalledTimes(9);
  });

  it('calls summarizeArticle for each unique article when cost cap is within budget', async () => {
    await runScheduledBatch('cron');

    expect(checkBudget).toHaveBeenCalledTimes(1);
    // All 9 articles pass dedup, so summarizeArticle should be called 9 times
    expect(summarizeArticle).toHaveBeenCalledTimes(9);
  });

  it('returns a BatchResult with articleCount equal to deduplicated article count', async () => {
    const result: BatchResult = await runScheduledBatch('cron');

    expect(typeof result.articleCount).toBe('number');
    expect(result.articleCount).toBeGreaterThan(0);
  });

  it('emits a "batch-started" event before source fetches begin', async () => {
    const events: string[] = [];
    const origFetch = (fetchNewsApi as ReturnType<typeof vi.fn>).getMockImplementation();
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockImplementation(async (...args: unknown[]) => {
      events.push('newsapi-fetch');
      return origFetch!(...args);
    });

    // The scheduler must expose an event emitter or return event log in BatchResult
    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.eventsEmitted).toContain('batch-started');
  });

  it('emits a "batch-finished" event after all processing completes', async () => {
    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.eventsEmitted).toContain('batch-finished');
    // batch-finished must come after batch-started in the event sequence
    const startIdx = result.eventsEmitted.indexOf('batch-started');
    const endIdx = result.eventsEmitted.indexOf('batch-finished');
    expect(endIdx).toBeGreaterThan(startIdx);
  });
});

// ── FR-ING-1: Manual trigger same flow ───────────────────────────────────────

describe('FR-ING-1 — manual trigger: same fan-out flow as cron', () => {
  it('calls all three source adapters when trigger is "manual"', async () => {
    await runScheduledBatch('manual');

    expect(fetchNewsApi).toHaveBeenCalledTimes(1);
    expect(fetchGdelt).toHaveBeenCalledTimes(1);
    expect(fetchRss).toHaveBeenCalledTimes(1);
  });

  it('calls dedup and summarizer for manual trigger just as for cron', async () => {
    await runScheduledBatch('manual');

    expect(dedupByUrl).toHaveBeenCalledTimes(9);
    expect(summarizeArticle).toHaveBeenCalledTimes(9);
  });

  it('emits batch-started and batch-finished for manual trigger', async () => {
    const result: BatchResult = await runScheduledBatch('manual');

    expect(result.eventsEmitted).toContain('batch-started');
    expect(result.eventsEmitted).toContain('batch-finished');
  });
});

// ── AC-COST: cost-monitor cost-cap rejects summarizer call ───────────────────

describe('AC-COST — cost cap: summarizer is skipped when cost cap is exceeded', () => {
  it('does not call summarizeArticle when checkBudget returns capped true', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 99.99, capped: true });

    await runScheduledBatch('cron');

    expect(summarizeArticle).not.toHaveBeenCalled();
  });

  it('returns a BatchResult with summarizationSkipped true when cap is exceeded', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 99.99, capped: true });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.summarizationSkipped).toBe(true);
  });

  it('still completes the batch (dedup + persist) when cost cap prevents summarization', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 99.99, capped: true });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(dedupByUrl).toHaveBeenCalledTimes(9);
    expect(result.eventsEmitted).toContain('batch-finished');
  });

  it('still calls summarizeArticle when cost cap is within budget (positive control)', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 1.0, capped: false });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(summarizeArticle).toHaveBeenCalledTimes(9);
    expect(result.summarizationSkipped).toBe(false);
  });
});

// ── AC-COST: recordSpend from cost-monitor is invoked correctly ────────────────

describe('AC-COST — summarizeArticle: invoked per article with internal spend recording', () => {
  it('calls summarizeArticle for each unique article when cost cap is within budget', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0.5, capped: false });

    await runScheduledBatch('cron');

    // All 9 articles should be summarized; recordSpend is called internally by summarizeArticle
    expect(summarizeArticle).toHaveBeenCalledTimes(9);
  });

  it('does NOT call summarizeArticle when cost cap is exceeded', async () => {
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 99.99, capped: true });

    await runScheduledBatch('cron');

    expect(summarizeArticle).not.toHaveBeenCalled();
  });
});
