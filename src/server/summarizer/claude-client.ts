/**
 * Claude Haiku API client wrapper.
 *
 * callHaiku — sends a summarisation prompt and returns the text + token usage.
 * Throws SummarizerClaudeError for non-text responses or empty content arrays.
 *
 * @anthropic-ai/sdk import is permitted in this file only (path-isolation rule).
 */

import Anthropic from '@anthropic-ai/sdk';
import { SummarizerClaudeError } from './errors';

const MAX_BODY_CHARS = 2_000;
const HAIKU_MODEL = 'claude-haiku-4-5';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface HaikuResult {
  text: string;
  usage: TokenUsage;
}

// Client is created at module load so test mocks can track the constructor call
// via Anthropic.mock.results[0] after vi.resetModules() + fresh import.
const client = new Anthropic({ apiKey: process.env['ANTHROPIC_API_KEY'] });

/**
 * Calls Claude Haiku to produce a 3-bullet summary from article title + body excerpt.
 */
export async function callHaiku(
  title: string,
  bodyExcerpt: string,
): Promise<HaikuResult> {
  const excerpt =
    bodyExcerpt.length > MAX_BODY_CHARS
      ? bodyExcerpt.slice(0, MAX_BODY_CHARS)
      : bodyExcerpt;

  const response = await client.messages.create({
    model: HAIKU_MODEL,
    max_tokens: 256,
    messages: [
      {
        role: 'user',
        content:
          `Summarise the following news article in exactly 3 concise bullet points (each starting with "- ").\n\n` +
          `Title: ${title}\n\n` +
          `Body:\n${excerpt}`,
      },
    ],
  });

  if (response.content.length === 0) {
    throw new SummarizerClaudeError('Claude returned an empty content array');
  }

  const first = response.content[0];
  if (!first || first.type !== 'text') {
    throw new SummarizerClaudeError(
      `Expected text content block, got: ${first?.type ?? 'undefined'}`,
    );
  }

  return {
    text: first.text,
    usage: {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    },
  };
}
