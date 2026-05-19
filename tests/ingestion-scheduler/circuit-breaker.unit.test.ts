/**
 * Unit tests for ingestion-scheduler: NewsAPI circuit breaker + daily quota
 *
 * Phase: G7B — frozen seams, module-unit TDD.
 * Exercises: circuit breaker open/hard-stop logic, daily quota counter,
 * selector ingest.newsapiDailyCount.
 *
 * AC covered: AC-14, AC-NEWSAPI-ALERT
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Module reset for state isolation ─────────────────────────────────────────
async function freshModuleSetup() {
  vi.resetModules();
  const { runScheduledBatch, getSelector } = await import('@server/ingestion/scheduler');
  return { runScheduledBatch, getSelector };
}

// ── Public API (frozen seam) ─────────────────────────────────────────────────
import {
  runScheduledBatch,
  getSelector,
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

function makeArticles(count: number, src: string) {
  return Array.from({ length: count }, (_, i) => ({
    id: `${src}-${i}`,
    url: `https://${src}.example.com/${i}`,
    title: `${src} ${i}`,
    publishedAt: new Date().toISOString(),
    source: src,
  }));
}

class NewsApiError extends Error {
  constructor(public statusCode: number, msg: string) {
    super(msg);
    this.name = 'NewsApiHttpError';
  }
}

// ── Setup / teardown ─────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
  (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'rss'), droppedStale: 0, droppedInvalid: 0 });
  (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
  (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
  (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });
  (sendAlert as ReturnType<typeof vi.fn>).mockResolvedValue({ messageId: 'msg-123', acceptedAt: new Date(), to: 'ops@newsapp.example' });
});

afterEach(() => {
  vi.clearAllMocks();
});

// ── AC-14: Circuit breaker opens at failure threshold ────────────────────────

describe('AC-14 — newsapi circuit breaker: opens at consecutive failure threshold', () => {
  it('emits "newsapi-circuit-open" event when newsapi fails N times consecutively', async () => {
    // Consecutive failures on newsapi
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(500, 'server error'));

    // Run enough batches to trip the circuit
    let circuitOpened = false;
    for (let i = 0; i < 5; i++) {
      const result: BatchResult = await runScheduledBatch('cron');
      if (result.eventsEmitted.some(e => e.startsWith('newsapi-circuit-open'))) {
        circuitOpened = true;
        break;
      }
    }

    expect(circuitOpened).toBe(true);
  });

  it('newsapi-circuit-open event includes the failure threshold count', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(500, 'server error'));

    let circuitOpenEvent: string | undefined;
    for (let i = 0; i < 5; i++) {
      const result: BatchResult = await runScheduledBatch('cron');
      circuitOpenEvent = result.eventsEmitted.find(e => e.startsWith('newsapi-circuit-open'));
      if (circuitOpenEvent) break;
    }

    expect(circuitOpenEvent).toBeDefined();
    // Event must carry threshold, e.g. "newsapi-circuit-open:3"
    expect(circuitOpenEvent).toMatch(/newsapi-circuit-open:\d+/);
  });

  it('continues processing gdelt and rss when newsapi circuit is open', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(500, 'server error'));

    // Trip the circuit breaker
    for (let i = 0; i < 5; i++) {
      await runScheduledBatch('cron');
    }

    vi.clearAllMocks();
    // gdelt and rss should still be called
    (fetchGdelt as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'gdelt'), droppedStale: 0, droppedInvalid: 0 });
    (fetchRss as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(2, 'rss'), droppedStale: 0, droppedInvalid: 0 });
    (dedupByUrl as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (dedupByTrgm as ReturnType<typeof vi.fn>).mockResolvedValue({ isDuplicate: false, canonicalId: null });
    (checkBudget as ReturnType<typeof vi.fn>).mockResolvedValue({ usd: 0, capped: false });
    (summarizeArticle as ReturnType<typeof vi.fn>).mockResolvedValue({ summary: 'stub', tokensUsed: 100 });

    await runScheduledBatch('cron');

    expect(fetchGdelt).toHaveBeenCalled();
    expect(fetchRss).toHaveBeenCalled();
  });

  it('does NOT emit newsapi-circuit-open when newsapi succeeds', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });

    const result: BatchResult = await runScheduledBatch('cron');

    expect(result.eventsEmitted).not.toContain(expect.stringMatching(/newsapi-circuit-open/));
  });
});

// ── AC-NEWSAPI-ALERT: Hard-stop emits event + sends email alert ──────────────

describe('AC-NEWSAPI-ALERT — newsapi circuit hard-stop: sends email-delivery alert', () => {
  it('emits "newsapi-circuit-hard-stop" after circuit has been open for the hard-stop threshold', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(429, 'quota exceeded'));

    let hardStopEmitted = false;
    for (let i = 0; i < 20; i++) {
      const result: BatchResult = await runScheduledBatch('cron');
      if (result.eventsEmitted.includes('newsapi-circuit-hard-stop')) {
        hardStopEmitted = true;
        break;
      }
    }

    expect(hardStopEmitted).toBe(true);
  });

  it('calls sendAlert on email-delivery when hard-stop is reached', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(429, 'quota exceeded'));

    for (let i = 0; i < 20; i++) {
      const result: BatchResult = await runScheduledBatch('cron');
      if (result.eventsEmitted.includes('newsapi-circuit-hard-stop')) break;
    }

    expect(sendAlert).toHaveBeenCalled();
    const [to, subject, body] = (sendAlert as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(subject).toContain('hard-stop');
    expect(to).toBe('ops@newsapp.example');
  });

  it('does NOT send alert email when circuit is open but hard-stop not yet reached', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(new NewsApiError(500, 'server error'));

    // Trigger one failure to open the circuit (below hard-stop threshold)
    const result: BatchResult = await runScheduledBatch('cron');

    expect(sendAlert).not.toHaveBeenCalled();
  });
});

// ── AC-14: newsapi daily quota counter ───────────────────────────────────────

describe('AC-14 — newsapi daily quota counter: selector ingest.newsapiDailyCount', () => {
  it('ingest.newsapiDailyCount selector returns a number', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(5, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });

    await runScheduledBatch('cron');

    const count = getSelector('ingest.newsapiDailyCount');
    expect(typeof count).toBe('number');
  });

  it('ingest.newsapiDailyCount increments after each successful newsapi fetch', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(5, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });

    await runScheduledBatch('cron');
    const after1 = getSelector('ingest.newsapiDailyCount') as number;

    await runScheduledBatch('cron');
    const after2 = getSelector('ingest.newsapiDailyCount') as number;

    expect(after2).toBeGreaterThan(after1);
  });

  it('batch is rejected / newsapi skipped when daily count reaches daily cap', async () => {
    // Saturate the counter by mocking the selector returning at-cap state
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockRejectedValue(
      Object.assign(new Error('daily cap exceeded'), { code: 'NEWSAPI_DAILY_CAP_EXCEEDED' })
    );

    const result: BatchResult = await runScheduledBatch('cron');

    // newsapi should be skipped or the batch should note it
    expect(result.sourcesSkipped).toContain('newsapi');
  });

  it('ingest.newsapiDailyCount selector resets at day boundary (UTC midnight)', async () => {
    vi.useFakeTimers();
    try {
      // Trigger a fetch to increment the counter
      (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(5, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });
      await runScheduledBatch('cron');

      const beforeReset = getSelector('ingest.newsapiDailyCount') as number;
      expect(beforeReset).toBeGreaterThan(0);

      // Advance clock to next day (UTC midnight)
      vi.setSystemTime(new Date(Date.now() + 24 * 60 * 60 * 1000));

      // After advancing past midnight, counter should reset
      const afterReset = getSelector('ingest.newsapiDailyCount') as number;
      expect(afterReset).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

// ── ingest.lastRunStatus selector ────────────────────────────────────────────

describe('AC-10 — ingest.lastRunStatus selector reflects latest batch result', () => {
  it('returns null before any batch has run', () => {
    const status = getSelector('ingest.lastRunStatus');
    // Before any run, selector should return null per spec's initial-null requirement
    expect(status).toBeNull();
  });

  it('returns the BatchResult shape after a successful batch', async () => {
    (fetchNewsApi as ReturnType<typeof vi.fn>).mockResolvedValue({ items: makeArticles(3, 'newsapi'), droppedStale: 0, droppedInvalid: 0 });

    await runScheduledBatch('cron');

    const status = getSelector('ingest.lastRunStatus') as BatchResult;
    expect(status).not.toBeNull();
    expect(typeof status.articleCount).toBe('number');
    expect(Array.isArray(status.eventsEmitted)).toBe(true);
  });
});
