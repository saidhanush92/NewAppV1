/**
 * AC-20: retry-with-exponential-backoff on transient Claude errors (3 attempts max)
 *
 * G7B unit tests for retryWithBackoff and callHaiku public API functions.
 * Mocks: @anthropic-ai/sdk, pg, @server/cost-monitor
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@anthropic-ai/sdk', () => {
  const mockCreate = vi.fn();
  return {
    default: vi.fn().mockImplementation(() => ({
      messages: { create: mockCreate },
    })),
    __mockCreate: mockCreate,
  };
});

vi.mock('pg', () => {
  const mockQuery = vi.fn();
  const mockPool = vi.fn().mockImplementation(() => ({
    query: mockQuery,
  }));
  return { Pool: mockPool, __mockQuery: mockQuery };
});

vi.mock('@server/cost-monitor', () => ({
  checkBudget: vi.fn(),
  recordSpend: vi.fn(),
}));

// ---------------------------------------------------------------------------
// Helper — resets module registry, restores mock implementations, re-imports.
// Required because vi.resetAllMocks() (global afterEach in setup.ts) removes
// the mock implementations set in the vi.mock() factory, so each test needs
// a fresh module load with implementations restored.
// ---------------------------------------------------------------------------

async function freshModuleSetup() {
  vi.resetModules();

  const pg = await import('pg');
  const PoolCtor = pg.Pool as ReturnType<typeof vi.fn>;
  PoolCtor.mockImplementation(() => ({ query: vi.fn() }));

  const anthropicMod = await import('@anthropic-ai/sdk');
  const AnthropicCtor = anthropicMod.default as ReturnType<typeof vi.fn>;
  AnthropicCtor.mockImplementation(() => ({ messages: { create: vi.fn() } }));

  const mod = await import('@server/summarizer');
  const costMonitor = await import('@server/cost-monitor');

  return { mod, costMonitor, PoolCtor, AnthropicCtor };
}

// ---------------------------------------------------------------------------
// describe: callHaiku — wraps Claude Haiku API call
// ---------------------------------------------------------------------------

describe('callHaiku — calls Claude Haiku with title and bodyExcerpt', () => {
  const TITLE = 'Test Article Title';
  const BODY_EXCERPT = 'The first few sentences of the article body...';

  let callHaiku: typeof import('@server/summarizer').callHaiku;
  let SummarizerClaudeError: typeof import('@server/summarizer').SummarizerClaudeError;
  let AnthropicCtor: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    const setup = await freshModuleSetup();
    callHaiku = setup.mod.callHaiku;
    SummarizerClaudeError = setup.mod.SummarizerClaudeError;
    AnthropicCtor = setup.AnthropicCtor;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function getClaudeMockCreate() {
    const anthropicInstance = AnthropicCtor.mock.results[0]?.value as
      | { messages: { create: ReturnType<typeof vi.fn> } }
      | undefined;
    if (!anthropicInstance) {
      throw new Error('Anthropic was never instantiated');
    }
    return anthropicInstance.messages.create;
  }

  it('returns text and usage when Claude responds successfully', async () => {
    const mockResponse = {
      content: [{ type: 'text', text: '- Point one.\n- Point two.\n- Point three.' }],
      usage: { input_tokens: 80, output_tokens: 30 },
    };
    getClaudeMockCreate().mockResolvedValueOnce(mockResponse);

    const result = await callHaiku(TITLE, BODY_EXCERPT);

    expect(result.text).toBe('- Point one.\n- Point two.\n- Point three.');
    expect(result.usage.inputTokens).toBeGreaterThanOrEqual(0);
    expect(result.usage.outputTokens).toBeGreaterThanOrEqual(0);
  });

  it('passes title and bodyExcerpt to the Claude API request payload', async () => {
    const mockResponse = {
      content: [{ type: 'text', text: '- A.\n- B.\n- C.' }],
      usage: { input_tokens: 50, output_tokens: 20 },
    };
    getClaudeMockCreate().mockResolvedValueOnce(mockResponse);

    await callHaiku(TITLE, BODY_EXCERPT);

    const callArgs = getClaudeMockCreate().mock.calls[0]![0] as Record<string, unknown>;
    const callArgsStr = JSON.stringify(callArgs);
    expect(callArgsStr).toContain(TITLE);
    expect(callArgsStr).toContain(BODY_EXCERPT);
  });

  it('negative — throws SummarizerClaudeError when Claude returns a non-text content type', async () => {
    getClaudeMockCreate().mockResolvedValueOnce({
      content: [{ type: 'tool_use', id: 'tool_1', name: 'dummy', input: {} }],
      usage: { input_tokens: 10, output_tokens: 0 },
    });

    await expect(callHaiku(TITLE, BODY_EXCERPT)).rejects.toThrow(SummarizerClaudeError);
  });

  it('negative — throws SummarizerClaudeError when Claude returns an empty content array', async () => {
    getClaudeMockCreate().mockResolvedValueOnce({
      content: [],
      usage: { input_tokens: 10, output_tokens: 0 },
    });

    await expect(callHaiku(TITLE, BODY_EXCERPT)).rejects.toThrow(SummarizerClaudeError);
  });
});

// ---------------------------------------------------------------------------
// describe: AC-20 — retryWithBackoff retries transient errors, max 3 attempts
// ---------------------------------------------------------------------------

describe('AC-20 — retryWithBackoff retries on transient error with exponential backoff', () => {
  let retryWithBackoff: typeof import('@server/summarizer').retryWithBackoff;
  let SummarizerRetryExhausted: typeof import('@server/summarizer').SummarizerRetryExhausted;
  let SummarizerClaudeError: typeof import('@server/summarizer').SummarizerClaudeError;

  beforeEach(async () => {
    vi.useFakeTimers();
    const setup = await freshModuleSetup();
    retryWithBackoff = setup.mod.retryWithBackoff;
    SummarizerRetryExhausted = setup.mod.SummarizerRetryExhausted;
    SummarizerClaudeError = setup.mod.SummarizerClaudeError;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the result immediately when the operation succeeds on first attempt', async () => {
    const op = vi.fn().mockResolvedValueOnce('success-value');

    const promise = retryWithBackoff(op, 3);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe('success-value');
    expect(op).toHaveBeenCalledTimes(1);
  });

  it('retries after transient failure and returns result on second attempt', async () => {
    const op = vi
      .fn()
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockResolvedValueOnce('retry-success');

    const promise = retryWithBackoff(op, 3);
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result).toBe('retry-success');
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('retries up to a maximum of 3 attempts before throwing SummarizerRetryExhausted', async () => {
    const op = vi
      .fn()
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'));

    const promise = retryWithBackoff(op, 3);
    // Suppress unhandled-rejection warning that fires before .rejects catches it
    promise.catch(() => {});
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow(SummarizerRetryExhausted);
    expect(op).toHaveBeenCalledTimes(3);
  });

  it('does NOT make a 4th attempt — exhausts exactly at the attempts limit', async () => {
    const op = vi
      .fn()
      .mockRejectedValue(new Error('always fails'));

    const promise = retryWithBackoff(op, 3);
    // Suppress unhandled-rejection warning that fires before .rejects catches it
    promise.catch(() => {});
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow(SummarizerRetryExhausted);
    expect(op).toHaveBeenCalledTimes(3);
  });

  it('applies a delay before each retry (second attempt is not immediate)', async () => {
    let secondCallMs = -1;
    let firstCallMs = -1;

    const op = vi.fn().mockImplementation(() => {
      if (op.mock.calls.length === 1) {
        firstCallMs = Date.now();
        return Promise.reject(new Error('transient'));
      }
      secondCallMs = Date.now();
      return Promise.resolve('ok');
    });

    vi.setSystemTime(0);
    const promise = retryWithBackoff(op, 3);
    await vi.runAllTimersAsync();
    await promise;

    // Second call must come after first call — delay was applied
    expect(secondCallMs).toBeGreaterThan(firstCallMs);
  });

  it('respects minimum baseDelay before second attempt (quantitative timing)', async () => {
    const op = vi
      .fn()
      .mockRejectedValueOnce(new Error('transient'))
      .mockResolvedValueOnce('ok');

    vi.setSystemTime(0);
    const promise = retryWithBackoff(op, 3);

    // Advance to baseDelay - 1ms; op should still have been called once only
    await vi.advanceTimersByTimeAsync(99); // assuming baseDelay is 100ms
    expect(op).toHaveBeenCalledTimes(1);

    // Advance 1ms more to cross baseDelay threshold; second call should fire
    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(op).toHaveBeenCalledTimes(2);
  });

  it('negative — does not swallow the underlying error message in SummarizerRetryExhausted', async () => {
    const op = vi
      .fn()
      .mockRejectedValueOnce(new Error('rate_limit_error'))
      .mockRejectedValueOnce(new Error('rate_limit_error'))
      .mockRejectedValueOnce(new Error('rate_limit_error'));

    const promise = retryWithBackoff(op, 3);
    // Suppress unhandled-rejection warning that fires before catch block below
    promise.catch(() => {});
    await vi.runAllTimersAsync();

    let caught: unknown;
    try {
      await promise;
    } catch (e) {
      caught = e;
    }

    expect(caught).toBeInstanceOf(SummarizerRetryExhausted);
    expect(String(caught)).toMatch(/rate_limit_error/);
  });

  it('negative — does not retry non-transient permanent errors (rethrows immediately)', async () => {
    // If the implementation distinguishes permanent vs transient errors,
    // a non-retryable error should propagate without further attempts.
    // We test that a SummarizerClaudeError (non-transient) propagates on attempt 1.
    const permanentError = new SummarizerClaudeError('invalid_request — bad prompt');
    const op = vi.fn().mockRejectedValueOnce(permanentError);

    const promise = retryWithBackoff(op, 3);
    // Suppress unhandled-rejection warning that fires before .rejects catches it
    promise.catch(() => {});
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow(SummarizerClaudeError);
    // Contract: exactly 1 attempt for a non-transient error (no retry)
    expect(op).toHaveBeenCalledTimes(1);
  });
});

// ---------------------------------------------------------------------------
// describe: AC-20 (integration of retry into summarizeArticle)
// ---------------------------------------------------------------------------

describe('AC-20 — summarizeArticle retries transient Claude errors, max 3 attempts', () => {
  // Import summarizeArticle and pg Pool inside this describe to ensure the
  // mock state is fresh. They share the same module-level vi.mock declarations.
  let summarizeArticle: typeof import('@server/summarizer').summarizeArticle;
  let SummarizerRetryExhausted: typeof import('@server/summarizer').SummarizerRetryExhausted;
  let costMonitor: typeof import('@server/cost-monitor');
  let PoolClass: ReturnType<typeof vi.fn>;
  let AnthropicCtor: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.useFakeTimers();
    const setup = await freshModuleSetup();
    summarizeArticle = setup.mod.summarizeArticle;
    SummarizerRetryExhausted = setup.mod.SummarizerRetryExhausted;
    costMonitor = setup.costMonitor;
    PoolClass = setup.PoolCtor;
    AnthropicCtor = setup.AnthropicCtor;

    vi.mocked(costMonitor.checkBudget).mockResolvedValue({ usd: 0.5, capped: false });
    vi.mocked(costMonitor.recordSpend).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function getCreateFromPool() {
    const instance = PoolClass.mock.results[0]?.value as
      | { query: ReturnType<typeof vi.fn> }
      | undefined;
    if (!instance) throw new Error('Pool not instantiated');
    return instance.query;
  }

  function getCreateFromAnthropic() {
    const instance = AnthropicCtor.mock.results[0]?.value as
      | { messages: { create: ReturnType<typeof vi.fn> } }
      | undefined;
    if (!instance) throw new Error('Anthropic not instantiated');
    return instance.messages.create;
  }

  it('succeeds after two transient Claude errors on the third attempt', async () => {
    getCreateFromPool().mockResolvedValueOnce({
      rows: [{
        id: 'art-1',
        title: 'Title',
        body: 'Body text here.',
      }],
    });

    getCreateFromAnthropic()
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockResolvedValueOnce({
        content: [{ type: 'text', text: '- A.\n- B.\n- C.' }],
        usage: { input_tokens: 60, output_tokens: 25 },
      });

    // Persist update
    getCreateFromPool().mockResolvedValueOnce({ rowCount: 1 });

    const promise = summarizeArticle('art-1');
    await vi.runAllTimersAsync();
    const result = await promise;

    expect(result.summary).toBe('- A.\n- B.\n- C.');
    expect(getCreateFromAnthropic()).toHaveBeenCalledTimes(3);
  });

  it('throws SummarizerRetryExhausted after 3 consecutive transient Claude failures', async () => {
    getCreateFromPool().mockResolvedValueOnce({
      rows: [{ id: 'art-2', title: 'Title', body: 'Body.' }],
    });

    getCreateFromAnthropic()
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'));

    const promise = summarizeArticle('art-2');
    // Suppress unhandled-rejection warning that fires before .rejects catches it
    promise.catch(() => {});
    await vi.runAllTimersAsync();

    await expect(promise).rejects.toThrow(SummarizerRetryExhausted);
    expect(getCreateFromAnthropic()).toHaveBeenCalledTimes(3);
  });
});
