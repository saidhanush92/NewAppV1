/**
 * Summarizer module — custom error classes.
 *
 * SummarizerRetryExhausted  — all retry attempts consumed by transient errors
 * SummarizerCostCapHit      — daily spend cap reached before Claude call
 * SummarizerClaudeError     — permanent / non-retryable Claude API error
 */

export class SummarizerRetryExhausted extends Error {
  readonly cause: unknown;

  constructor(message: string, cause: unknown) {
    super(message);
    this.name = 'SummarizerRetryExhausted';
    this.cause = cause;
    Object.setPrototypeOf(this, SummarizerRetryExhausted.prototype);
  }
}

export class SummarizerCostCapHit extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SummarizerCostCapHit';
    Object.setPrototypeOf(this, SummarizerCostCapHit.prototype);
  }
}

export class SummarizerClaudeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SummarizerClaudeError';
    Object.setPrototypeOf(this, SummarizerClaudeError.prototype);
  }
}
