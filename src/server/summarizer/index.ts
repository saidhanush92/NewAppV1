/**
 * Summarizer service — public command entry point.
 *
 * AC-19: summarizeArticle produces a 3-bullet summary from an article body.
 * AC-20: transient Claude errors are retried (max 3 attempts) with exponential backoff.
 * AC-21: daily spend cap is checked before invoking Claude.
 * FR-SUM-1: generated summary is persisted to articles.summary; cost is recorded after success.
 *
 * ONLY this module is permitted to import @server/cost-monitor.
 * @anthropic-ai/sdk import lives in claude-client.ts (path-isolation rule).
 */

import { Pool } from 'pg';
import { checkBudget, recordSpend } from '@server/cost-monitor';
import { callHaiku } from './claude-client';
import { retryWithBackoff } from './retry-policy';
import { SummarizerCostCapHit } from './errors';

// ---------------------------------------------------------------------------
// Re-export public surface
// ---------------------------------------------------------------------------

export { callHaiku } from './claude-client';
export { retryWithBackoff } from './retry-policy';
export { SummarizerRetryExhausted, SummarizerCostCapHit, SummarizerClaudeError } from './errors';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_RETRY_ATTEMPTS = 3;
// claude-haiku-4-5 pricing: $0.00025/1K input, $0.00125/1K output
const HAIKU_INPUT_COST_PER_1K = 0.00025;
const HAIKU_OUTPUT_COST_PER_1K = 0.00125;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SummaryResult {
  summary: string;
  tokensUsed: number;
}

interface ArticleRow {
  id: string;
  title: string;
  body: string;
}

// ---------------------------------------------------------------------------
// DB pool — created at module level so test mocks can track the constructor
// call via Pool.mock.results[0] after vi.resetModules() + fresh import.
// ---------------------------------------------------------------------------

const pool = new Pool({ connectionString: process.env['DATABASE_URL'] });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function estimateCostUsd(inputTokens: number, outputTokens: number): number {
  return (
    (inputTokens / 1_000) * HAIKU_INPUT_COST_PER_1K +
    (outputTokens / 1_000) * HAIKU_OUTPUT_COST_PER_1K
  );
}

// ---------------------------------------------------------------------------
// Command
// ---------------------------------------------------------------------------

/**
 * Fetches the article, checks the budget, calls Claude Haiku (with retry),
 * persists the summary, records spend, and returns the SummaryResult.
 */
export async function summarizeArticle(articleId: string): Promise<SummaryResult> {
  // Fetch article
  const articleResult = await pool.query<ArticleRow>(
    'SELECT id, title, body FROM articles WHERE id = $1',
    [articleId],
  );

  const row = articleResult.rows[0];
  if (!row) {
    throw new Error(`Article not found: ${articleId}`);
  }

  // AC-21: budget gate before Claude call
  const dateUtc = todayUtc();
  const budget = await checkBudget(dateUtc);
  if (budget.capped) {
    throw new SummarizerCostCapHit(
      `Daily spend cap reached ($${budget.usd.toFixed(4)}) — aborting summarisation`,
    );
  }

  // AC-20: call Haiku with retry
  const haikuResult = await retryWithBackoff(
    () => callHaiku(row.title, row.body),
    MAX_RETRY_ATTEMPTS,
  );

  // FR-SUM-1: persist summary
  await pool.query(
    'UPDATE articles SET summary = $1 WHERE id = $2',
    [haikuResult.text, articleId],
  );

  // FR-SUM-1: record spend
  const costUsd = estimateCostUsd(
    haikuResult.usage.inputTokens,
    haikuResult.usage.outputTokens,
  );
  await recordSpend(dateUtc, costUsd, 1);

  return {
    summary: haikuResult.text,
    tokensUsed: haikuResult.usage.inputTokens + haikuResult.usage.outputTokens,
  };
}
