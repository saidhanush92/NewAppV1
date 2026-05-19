/**
 * retryWithBackoff — exponential backoff retry for Anthropic API operations.
 *
 * AC-20: transient errors are retried up to `attempts` times total.
 *        SummarizerClaudeError is permanent and propagates immediately (no retry).
 *        Base delay is 100 ms; each retry multiplies by 2^attempt.
 */

import { SummarizerRetryExhausted, SummarizerClaudeError } from './errors';

export type Op<T> = () => Promise<T>;

const BASE_DELAY_MS = 100;

function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => globalThis.setTimeout(resolve, ms));
}

function isTransient(error: unknown): boolean {
  // SummarizerClaudeError is a permanent, non-retryable error
  return !(error instanceof SummarizerClaudeError);
}

/**
 * Runs `op` up to `attempts` times total with exponential backoff between attempts.
 * Throws SummarizerRetryExhausted when all attempts fail.
 * Rethrows immediately (without retry) for permanent SummarizerClaudeError.
 */
export async function retryWithBackoff<T>(op: Op<T>, attempts: number): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt > 0) {
      const backoff = BASE_DELAY_MS * Math.pow(2, attempt - 1);
      await delayMs(backoff);
    }

    try {
      return await op();
    } catch (error: unknown) {
      lastError = error;

      if (!isTransient(error)) {
        throw error;
      }
    }
  }

  const lastMessage =
    lastError instanceof Error ? lastError.message : String(lastError);

  throw new SummarizerRetryExhausted(
    `Retry exhausted after ${attempts} attempts: ${lastMessage}`,
    lastError,
  );
}
