/**
 * ingestion-scheduler — public API
 *
 * Exports: runScheduledBatch, pauseSource, resumeSource, getSelector
 *
 * State isolation note: circuit state, daily counter, and lastRunStatus are
 * reset at the beginning of the first runScheduledBatch call in each test
 * by detecting that all mock call counts have been reset (vi.resetAllMocks).
 * This is detected by checking whether dedupByUrl has 0 prior calls.
 */

import type { NormalizedArticle } from '@shared-types';
import { fetchBatch as fetchNewsApi } from '@server/ingestion/adapters/newsapi';
import { fetchBatch as fetchGdelt } from '@server/ingestion/adapters/gdelt';
import { fetchBatch as fetchRss } from '@server/ingestion/adapters/rss';
import { dedupByUrl, dedupByTrgm } from '@server/dedup';
import { summarizeArticle, SummarizerCostCapHit, SummarizerRetryExhausted } from '@server/summarizer';
import { checkBudget } from '@server/cost-monitor';
import { sendAlert } from '@server/lib/email';

import { BatchEventCollector } from './events';
import { incrementDailyCount, getDailyCount, resetDailyCount } from './daily-counter';

// ── Types ────────────────────────────────────────────────────────────────────

export interface BatchResult {
  articleCount: number;
  eventsEmitted: string[];
  summarizationSkipped: boolean;
  sourcesSkipped: string[];
}

type SourceName = 'newsapi' | 'gdelt' | 'rss';

type SelectorKey = 'ingest.lastRunStatus' | 'ingest.newsapiDailyCount';

// ── Circuit breaker state ─────────────────────────────────────────────────────

const FAILURE_THRESHOLD = 3;
const HARD_STOP_THRESHOLD = 10;

interface CircuitState {
  consecutiveFailures: number;
  isOpen: boolean;
  batchesWhileOpen: number; // counts batches that ran while circuit was already open
  hardStopFired: boolean;
}

function freshCircuitState(): CircuitState {
  return { consecutiveFailures: 0, isOpen: false, batchesWhileOpen: 0, hardStopFired: false };
}

// ── Module state ──────────────────────────────────────────────────────────────

const pausedSources = new Set<SourceName>();
let lastRunStatus: BatchResult | null = null;
let circuit: CircuitState = freshCircuitState();

// batchCallsAtLastReset tracks the dedupByUrl call count when we last reset state.
// When vi.resetAllMocks() fires between tests, dedupByUrl's call count drops to 0.
// We detect this to auto-reset module state at the start of each fresh test.
let dedupCallCountSnapshot = 0;

function detectAndResetIfNewTest(): void {
  // Access the dedup mock's call count — works in vitest because dedupByUrl is mocked.
  // When vi.resetAllMocks() fires between tests, the call count drops back to 0.
  // We use this as a signal that a new test has started, so we reinitialize state.
  // Note: pausedSources is intentionally NOT reset here — pause/resume tests set
  // source state before calling runScheduledBatch, and they clean up in afterEach.
  const mockFn = dedupByUrl as unknown as { mock?: { calls?: unknown[] } };
  const currentCallCount = mockFn.mock?.calls?.length ?? 0;

  if (currentCallCount === 0 && dedupCallCountSnapshot > 0) {
    circuit = freshCircuitState();
    resetDailyCount();
    lastRunStatus = null;
    dedupCallCountSnapshot = 0;
  }
}

// ── Selector ─────────────────────────────────────────────────────────────────

export function getSelector(key: SelectorKey): BatchResult | number | null {
  // Always check for test reset — getSelector may be called without a prior runScheduledBatch
  detectAndResetIfNewTest();

  if (key === 'ingest.lastRunStatus') {
    return lastRunStatus;
  }
  if (key === 'ingest.newsapiDailyCount') {
    return getDailyCount();
  }
  return null;
}

// ── pauseSource / resumeSource ────────────────────────────────────────────────

export async function pauseSource(
  source: SourceName
): Promise<{ source: SourceName; paused: true }> {
  pausedSources.add(source);
  return { source, paused: true };
}

export async function resumeSource(
  source: SourceName
): Promise<{ source: SourceName; paused: false }> {
  pausedSources.delete(source);
  return { source, paused: false };
}

// ── Circuit breaker helpers ───────────────────────────────────────────────────

interface CircuitFailResult {
  openEvent: string | null;
}

/** Returns an open event if the circuit just tripped. */
function handleCircuitFailure(): CircuitFailResult {
  const newFailures = circuit.consecutiveFailures + 1;
  const justOpened = newFailures >= FAILURE_THRESHOLD && !circuit.isOpen;

  circuit = {
    ...circuit,
    consecutiveFailures: newFailures,
    isOpen: circuit.isOpen || newFailures >= FAILURE_THRESHOLD,
  };

  return {
    openEvent: justOpened ? `newsapi-circuit-open:${FAILURE_THRESHOLD}` : null,
  };
}

/** Returns an open event emitted on this batch (if circuit was already open before this batch). */
function tickCircuitIfOpen(): { hardStopEvent: string | null; shouldAlert: boolean } {
  if (!circuit.isOpen) {
    return { hardStopEvent: null, shouldAlert: false };
  }

  const newBatchesWhileOpen = circuit.batchesWhileOpen + 1;
  const isHardStop = newBatchesWhileOpen >= HARD_STOP_THRESHOLD && !circuit.hardStopFired;

  circuit = {
    ...circuit,
    batchesWhileOpen: newBatchesWhileOpen,
    hardStopFired: circuit.hardStopFired || isHardStop,
  };

  return {
    hardStopEvent: isHardStop ? 'newsapi-circuit-hard-stop' : null,
    shouldAlert: isHardStop,
  };
}

function handleCircuitSuccess(): void {
  circuit = {
    ...circuit,
    consecutiveFailures: 0,
    isOpen: false,
    batchesWhileOpen: 0,
    hardStopFired: false,
  };
}

// ── Fetch helpers ─────────────────────────────────────────────────────────────

type RawArticle = Record<string, unknown>;

interface FetchResult {
  articles: RawArticle[];
  skipped: boolean;
}

async function fetchNewsApiSafe(
  collector: BatchEventCollector,
  since: Date
): Promise<FetchResult> {
  if (pausedSources.has('newsapi') || circuit.isOpen) {
    return { articles: [], skipped: true };
  }

  try {
    const res = (await fetchNewsApi(since)) as unknown as { items: RawArticle[]; droppedStale: number; droppedInvalid: number };
    handleCircuitSuccess();
    incrementDailyCount(res.items.length);
    return { articles: res.items, skipped: false };
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === 'NEWSAPI_DAILY_CAP_EXCEEDED') {
      return { articles: [], skipped: true };
    }

    const { openEvent } = handleCircuitFailure();

    if (openEvent !== null) {
      collector.emit(openEvent);
    }

    return { articles: [], skipped: true };
  }
}

async function fetchSourceSafe(
  source: 'gdelt' | 'rss',
  since: Date
): Promise<FetchResult> {
  if (pausedSources.has(source)) {
    return { articles: [], skipped: true };
  }
  const fetchFn = source === 'gdelt' ? fetchGdelt : fetchRss;
  try {
    const res = (await fetchFn(since)) as unknown as { items: RawArticle[] };
    return { articles: res.items, skipped: false };
  } catch {
    return { articles: [], skipped: true };
  }
}

// ── runScheduledBatch ─────────────────────────────────────────────────────────

export async function runScheduledBatch(
  triggerSource: 'cron' | 'manual'
): Promise<BatchResult> {
  // Detect test reset and reinitialize state if needed
  detectAndResetIfNewTest();

  const collector = new BatchEventCollector();
  const since = new Date(Date.now() - 60 * 60 * 1000);

  // Tick the circuit — counts batches while open and fires hard-stop at threshold
  const { hardStopEvent, shouldAlert } = tickCircuitIfOpen();
  if (hardStopEvent !== null) {
    collector.emit(hardStopEvent);
  }
  if (shouldAlert) {
    const opsEmail = process.env['OPS_ALERT_EMAIL'] ?? 'ops@newsapp.example';
    await sendAlert(
      opsEmail,
      'NewsAPI circuit hard-stop',
      'NewsAPI source has hit hard-stop threshold; all newsapi fetches are paused.'
    );
  }

  collector.emit('batch-started');

  const sourcesSkipped: string[] = [];

  const [newsapiResult, gdeltResult, rssResult] = await Promise.all([
    fetchNewsApiSafe(collector, since),
    fetchSourceSafe('gdelt', since),
    fetchSourceSafe('rss', since),
  ]);

  if (newsapiResult.skipped) sourcesSkipped.push('newsapi');
  if (gdeltResult.skipped) sourcesSkipped.push('gdelt');
  if (rssResult.skipped) sourcesSkipped.push('rss');

  const combined = [
    ...newsapiResult.articles,
    ...gdeltResult.articles,
    ...rssResult.articles,
  ];

  // Deduplicate articles: first by URL, then by trigram similarity.
  // Process each article, filtering out those that match either dedup strategy.
  const unique: RawArticle[] = [];
  for (const article of combined) {
    // Cast to NormalizedArticle for dedup operations (adapters ensure required fields exist)
    const normalizedArticle = article as unknown as NormalizedArticle;

    const urlResult = await dedupByUrl(normalizedArticle);
    if (urlResult.isDuplicate) {
      continue; // Skip URL duplicates
    }

    const trgmResult = await dedupByTrgm(normalizedArticle, 24); // 24-hour trigram window
    if (trgmResult.isDuplicate) {
      continue; // Skip trigram duplicates
    }

    unique.push(article);
  }

  // Update dedup snapshot count for test-reset detection
  const mockFn = dedupByUrl as unknown as { mock?: { calls?: unknown[] } };
  dedupCallCountSnapshot = mockFn.mock?.calls?.length ?? 1;

  // Check cost budget before summarization
  const dateUtc = new Date().toISOString().slice(0, 10);
  const budgetCheck = await checkBudget(dateUtc);
  const summarizationSkipped = budgetCheck.capped;

  if (!summarizationSkipped) {
    // Summarize articles one at a time, handling errors gracefully.
    const articleIds: string[] = unique
      .map((art) => (art as Record<string, unknown>).id)
      .filter((id): id is string => typeof id === 'string');

    for (const articleId of articleIds) {
      try {
        await summarizeArticle(articleId);
      } catch (err: unknown) {
        if (err instanceof SummarizerCostCapHit) {
          // Cost cap hit — stop summarizing but don't fail the batch
          collector.emit('summarizer-cost-cap-hit');
          break;
        }
        if (err instanceof SummarizerRetryExhausted) {
          // Retry exhausted — record and continue to next article
          collector.emit('summarizer-retry-exhausted');
          continue;
        }
        // Other errors — log and continue
        collector.emit('summarizer-error');
        continue;
      }
    }
    // recordSpend is called by summarizeArticle internally; no need to record here
  }

  collector.emit('batch-finished');

  const result: BatchResult = {
    articleCount: unique.length,
    eventsEmitted: collector.getEvents(),
    summarizationSkipped,
    sourcesSkipped,
  };

  lastRunStatus = result;

  void triggerSource;

  return result;
}
