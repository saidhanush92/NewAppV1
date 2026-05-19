/**
 * AC-19: summarizer produces 3-bullet summary from article body
 * AC-21: respect cost-monitor budget — throw SummarizerCostCapHit when checkBudget returns capped:true
 * FR-SUM-1: summary persists to articles.summary; calls cost-monitor.recordSpend after success
 *
 * G7B unit tests — mocks: @anthropic-ai/sdk, pg Pool, @server/cost-monitor
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — declared BEFORE importing the module under test so vi.mock hoisting
// places them before the first module execution.
// ---------------------------------------------------------------------------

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
// Shared test fixtures
// ---------------------------------------------------------------------------

const ARTICLE_ID = 'article-abc-123';

const ARTICLE_ROW = {
  id: ARTICLE_ID,
  title: 'New Climate Report Released',
  body: 'Scientists have published a landmark climate study showing accelerating ice melt. '
    + 'Temperatures are rising faster than models predicted. '
    + 'Governments are being urged to act immediately.',
};

const THREE_BULLET_SUMMARY =
  '- Scientists published a landmark climate study.\n'
  + '- Temperatures rising faster than models predicted.\n'
  + '- Governments urged to act immediately.';

const MOCK_CLAUDE_RESPONSE = {
  content: [{ type: 'text', text: THREE_BULLET_SUMMARY }],
  usage: { input_tokens: 120, output_tokens: 40 },
};

// ---------------------------------------------------------------------------
// Shared beforeEach helper — resets module registry, restores mock impls,
// and imports the module fresh so Pool + Anthropic are correctly instantiated.
// ---------------------------------------------------------------------------

interface TestContext {
  summarizeArticle: typeof import('@server/summarizer').summarizeArticle;
  SummarizerCostCapHit: typeof import('@server/summarizer').SummarizerCostCapHit;
  costMonitor: typeof import('@server/cost-monitor');
  PoolCtor: ReturnType<typeof vi.fn>;
  AnthropicCtor: ReturnType<typeof vi.fn>;
}

async function freshModuleSetup(): Promise<TestContext> {
  vi.resetModules();

  // Restore mock implementations after vi.resetAllMocks() removed them.
  // Must happen before the module is imported so the module's module-level
  // new Pool() / new Anthropic() calls get a valid implementation.
  const pg = await import('pg');
  const PoolCtor = pg.Pool as ReturnType<typeof vi.fn>;
  PoolCtor.mockImplementation(() => ({ query: vi.fn() }));

  const anthropicMod = await import('@anthropic-ai/sdk');
  const AnthropicCtor = anthropicMod.default as ReturnType<typeof vi.fn>;
  AnthropicCtor.mockImplementation(() => ({ messages: { create: vi.fn() } }));

  // Now import the module — module-level new Pool() and new Anthropic() fire.
  const mod = await import('@server/summarizer');
  const costMonitor = await import('@server/cost-monitor');

  return {
    summarizeArticle: mod.summarizeArticle,
    SummarizerCostCapHit: mod.SummarizerCostCapHit,
    costMonitor,
    PoolCtor,
    AnthropicCtor,
  };
}

// ---------------------------------------------------------------------------
// describe: AC-19 — summarizer produces 3-bullet summary from article body
// ---------------------------------------------------------------------------

describe('AC-19 — summarizer produces 3-bullet summary from article body', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await freshModuleSetup();
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 0.5, capped: false });
    vi.mocked(ctx.costMonitor.recordSpend).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function getPoolMockQuery() {
    const poolInstance = ctx.PoolCtor.mock.results[0]?.value as
      | { query: ReturnType<typeof vi.fn> }
      | undefined;
    if (!poolInstance) {
      throw new Error('Pool was never instantiated — is the module under test importing it?');
    }
    return poolInstance.query;
  }

  function getClaudeMockCreate() {
    const anthropicInstance = ctx.AnthropicCtor.mock.results[0]?.value as
      | { messages: { create: ReturnType<typeof vi.fn> } }
      | undefined;
    if (!anthropicInstance) {
      throw new Error('Anthropic was never instantiated — is the module under test importing it?');
    }
    return anthropicInstance.messages.create;
  }

  it('returns a SummaryResult with a 3-bullet summary when Claude responds successfully', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    // Second query: UPDATE articles SET summary
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });

    const result = await ctx.summarizeArticle(ARTICLE_ID);

    expect(result.summary).toBe(THREE_BULLET_SUMMARY);
    expect(result.tokensUsed).toBeGreaterThan(0);
  });

  it('summary text contains exactly 3 bullet lines starting with "-"', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });

    const result = await ctx.summarizeArticle(ARTICLE_ID);

    const bullets = result.summary
      .split('\n')
      .filter((line: string) => line.trim().startsWith('-'));
    expect(bullets).toHaveLength(3);
  });

  it('persists the generated summary to the articles table (FR-SUM-1)', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });

    await ctx.summarizeArticle(ARTICLE_ID);

    const updateCall = getPoolMockQuery().mock.calls.find((args: unknown[]) => {
      const sql = String(args[0]);
      return /UPDATE\s+articles/i.test(sql) && /SET\s+summary/i.test(sql);
    });

    expect(updateCall).toBeDefined();
    // The UPDATE must use the article ID as the WHERE parameter
    const params = updateCall![1] as unknown[];
    expect(params).toContain(ARTICLE_ID);
  });

  it('negative — rejects with a descriptive error when no article row is found', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [] });

    await expect(ctx.summarizeArticle(ARTICLE_ID)).rejects.toThrow(ARTICLE_ID);
  });
});

// ---------------------------------------------------------------------------
// describe: FR-SUM-1 — calls cost-monitor.recordSpend after successful summary
// ---------------------------------------------------------------------------

describe('FR-SUM-1 — calls cost-monitor.recordSpend after successful summary', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await freshModuleSetup();
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 0.5, capped: false });
    vi.mocked(ctx.costMonitor.recordSpend).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function getPoolMockQuery() {
    const poolInstance = ctx.PoolCtor.mock.results[0]?.value as
      | { query: ReturnType<typeof vi.fn> }
      | undefined;
    if (!poolInstance) {
      throw new Error('Pool was never instantiated — is the module under test importing it?');
    }
    return poolInstance.query;
  }

  function getClaudeMockCreate() {
    const anthropicInstance = ctx.AnthropicCtor.mock.results[0]?.value as
      | { messages: { create: ReturnType<typeof vi.fn> } }
      | undefined;
    if (!anthropicInstance) {
      throw new Error('Anthropic was never instantiated — is the module under test importing it?');
    }
    return anthropicInstance.messages.create;
  }

  it('calls recordSpend with a positive usd amount and articlesSummarized=1 after success', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });

    await ctx.summarizeArticle(ARTICLE_ID);

    expect(ctx.costMonitor.recordSpend).toHaveBeenCalledOnce();
    const [dateUtc, usd, articlesSummarized] = vi.mocked(ctx.costMonitor.recordSpend).mock.calls[0]!;
    expect(typeof dateUtc).toBe('string');
    expect(usd).toBeGreaterThan(0);
    expect(articlesSummarized).toBe(1);
  });

  it('dateUtc passed to recordSpend is a valid ISO date string (YYYY-MM-DD)', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });

    await ctx.summarizeArticle(ARTICLE_ID);

    const [dateUtc] = vi.mocked(ctx.costMonitor.recordSpend).mock.calls[0]!;
    expect(dateUtc).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('negative — does NOT call recordSpend when the Claude call fails', async () => {
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    // All three retry attempts fail
    getClaudeMockCreate()
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'))
      .mockRejectedValueOnce(new Error('overloaded_error'));

    await expect(ctx.summarizeArticle(ARTICLE_ID)).rejects.toThrow();
    expect(ctx.costMonitor.recordSpend).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// describe: AC-21 — throw SummarizerCostCapHit when checkBudget returns capped:true
// ---------------------------------------------------------------------------

describe('AC-21 — throw SummarizerCostCapHit when budget is capped', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await freshModuleSetup();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function getPoolMockQuery() {
    const poolInstance = ctx.PoolCtor.mock.results[0]?.value as
      | { query: ReturnType<typeof vi.fn> }
      | undefined;
    if (!poolInstance) {
      throw new Error('Pool was never instantiated — is the module under test importing it?');
    }
    return poolInstance.query;
  }

  function getClaudeMockCreate() {
    const anthropicInstance = ctx.AnthropicCtor.mock.results[0]?.value as
      | { messages: { create: ReturnType<typeof vi.fn> } }
      | undefined;
    if (!anthropicInstance) {
      throw new Error('Anthropic was never instantiated — is the module under test importing it?');
    }
    return anthropicInstance.messages.create;
  }

  it('throws SummarizerCostCapHit without calling Claude when budget is capped', async () => {
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 5.0, capped: true });
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });

    await expect(ctx.summarizeArticle(ARTICLE_ID)).rejects.toThrow(ctx.SummarizerCostCapHit);
    expect(getClaudeMockCreate()).not.toHaveBeenCalled();
  });

  it('calls checkBudget before invoking Claude — budget gate executes first', async () => {
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 5.0, capped: true });
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });

    await expect(ctx.summarizeArticle(ARTICLE_ID)).rejects.toThrow(ctx.SummarizerCostCapHit);
    expect(ctx.costMonitor.checkBudget).toHaveBeenCalledOnce();
  });

  it('does NOT persist a summary when budget is capped', async () => {
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 5.0, capped: true });
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });

    await expect(ctx.summarizeArticle(ARTICLE_ID)).rejects.toThrow(ctx.SummarizerCostCapHit);

    const updateCall = getPoolMockQuery().mock.calls.find((args: unknown[]) => {
      const sql = String(args[0]);
      return /UPDATE\s+articles/i.test(sql) && /SET\s+summary/i.test(sql);
    });
    expect(updateCall).toBeUndefined();
  });

  it('negative — does NOT throw SummarizerCostCapHit when capped is false', async () => {
    vi.mocked(ctx.costMonitor.checkBudget).mockResolvedValue({ usd: 1.0, capped: false });
    getPoolMockQuery().mockResolvedValueOnce({ rows: [ARTICLE_ROW] });
    getClaudeMockCreate().mockResolvedValueOnce(MOCK_CLAUDE_RESPONSE);
    getPoolMockQuery().mockResolvedValueOnce({ rowCount: 1 });
    vi.mocked(ctx.costMonitor.recordSpend).mockResolvedValue(undefined);

    const result = await ctx.summarizeArticle(ARTICLE_ID);
    expect(result.summary).toBe(THREE_BULLET_SUMMARY);
  });
});
