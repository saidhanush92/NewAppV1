/**
 * Shared TypeScript types — NewsApp
 * Location: src/shared-types/** (architecture.rules.yaml §shared_types)
 * Frozen after Gate 5. All cross-module types exported from here.
 */

export * from "./errors";

// ---------------------------------------------------------------------------
// Core domain types
// ---------------------------------------------------------------------------

export interface User {
  id: string;
  email: string;
  topics: Topic[] | null;
  onboardedAt: Date | null;
  lastLoginAt: Date | null;
}

export interface SessionUser {
  id: string;
  email: string;
}

/**
 * Canonical Session shape — mirrors src/server/auth/session/types.ts.
 * Sprint G7A normalization: aligned to the nested form already used by every
 * consumer (auth-session, saved-api, routing). The previous flat form was
 * dead code.
 */
export interface Session {
  sessionId: string;
  user: SessionUser;
  expiresAt: Date;
}

export interface NormalizedArticle {
  id: string;
  url: string;
  canonicalUrl: string;
  title: string;
  bodyExcerpt: string;
  publishedAt: Date;
  source: string;
  topic: Topic;
  additionalSources: string[];
  dedupStatus: "canonical" | "duplicate" | "pending";
  summary: string | null;
  summaryFailed: boolean;
  summaryFailedReason: string | null;
}

export interface ArticleDetail extends NormalizedArticle {
  readTimeMinutes: number;
}

export interface FeedPage {
  items: NormalizedArticle[];
  nextCursor: string | null;
  total: number;
}

export interface SavedPage {
  items: NormalizedArticle[];
  nextCursor: string | null;
  total: number;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface SummaryResult {
  articleId: string;
  summary: string;
  usage: TokenUsage;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export interface DeliveryReceipt {
  messageId: string;
  sentAt: Date;
}

export interface BatchResult {
  runId: string;
  status: "success" | "partial" | "failed";
  articlesIngested: number;
  articlesSummarized: number;
  errors: string[];
}

export interface TopicRageRate {
  topic: string;
  rageRate: number;
  sampleCount: number;
}

export type Topic = "tech" | "business" | "world" | "science" | "sports";

export const TOPICS: Topic[] = ["tech", "business", "world", "science", "sports"];
