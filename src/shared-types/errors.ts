/**
 * Base error class for all NewsApp errors.
 * All thrown errors MUST extend AppError (architecture.rules.yaml §errors).
 * Frozen after Gate 5 — no new fields without architectural review.
 */
export class AppError extends Error {
  /** Machine-readable error code for client/logging correlation. */
  readonly code: string;
  /** HTTP status hint (optional, for API surface errors). */
  readonly statusHint?: number;

  constructor(message: string, code: string, statusHint?: number) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusHint = statusHint;
    // Maintain proper stack trace in V8
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

// ---------------------------------------------------------------------------
// Auth errors
// ---------------------------------------------------------------------------

export class InvalidTokenError extends AppError {
  constructor(message = "Invalid magic link token") {
    super(message, "INVALID_TOKEN", 400);
  }
}

export class TokenExpiredError extends AppError {
  constructor(message = "Magic link token has expired") {
    super(message, "TOKEN_EXPIRED", 400);
  }
}

export class TokenAlreadyUsedError extends AppError {
  constructor(message = "Magic link token has already been used") {
    super(message, "TOKEN_ALREADY_USED", 400);
  }
}

export class EmailNotAllowlistedError extends AppError {
  constructor(message = "Email address is not allowlisted") {
    super(message, "EMAIL_NOT_ALLOWLISTED", 403);
  }
}

export class SessionExpiredError extends AppError {
  constructor(message = "Session has expired") {
    super(message, "SESSION_EXPIRED", 401);
  }
}

export class SessionNotFoundError extends AppError {
  constructor(message = "Session not found") {
    super(message, "SESSION_NOT_FOUND", 401);
  }
}

// ---------------------------------------------------------------------------
// Rate limiting errors
// ---------------------------------------------------------------------------

export class RateLimitedError extends AppError {
  constructor(message = "Rate limit exceeded") {
    super(message, "RATE_LIMITED", 429);
  }
}

// ---------------------------------------------------------------------------
// Feed / article errors
// ---------------------------------------------------------------------------

export class FeedQueryError extends AppError {
  constructor(message = "Feed query failed") {
    super(message, "FEED_QUERY_ERROR", 500);
  }
}

export class UnauthorizedFeedAccess extends AppError {
  constructor(message = "Unauthorized feed access") {
    super(message, "UNAUTHORIZED_FEED_ACCESS", 401);
  }
}

// ---------------------------------------------------------------------------
// Saved / dismissed errors
// ---------------------------------------------------------------------------

export class AlreadySavedError extends AppError {
  constructor(message = "Article is already saved") {
    super(message, "ALREADY_SAVED", 409);
  }
}

export class AlreadyDismissedError extends AppError {
  constructor(message = "Article is already dismissed") {
    super(message, "ALREADY_DISMISSED", 409);
  }
}

export class GraceExpiredError extends AppError {
  constructor(message = "Undo grace period has expired") {
    super(message, "GRACE_EXPIRED", 410);
  }
}

export class NeverDismissedError extends AppError {
  constructor(message = "Article was never dismissed") {
    super(message, "NEVER_DISMISSED", 404);
  }
}

export class UnauthorizedSavedAccess extends AppError {
  constructor(message = "Unauthorized saved list access") {
    super(message, "UNAUTHORIZED_SAVED_ACCESS", 401);
  }
}

// ---------------------------------------------------------------------------
// User preferences errors
// ---------------------------------------------------------------------------

export class ZeroTopicsError extends AppError {
  constructor(message = "At least one topic must be selected") {
    super(message, "ZERO_TOPICS", 400);
  }
}

// ---------------------------------------------------------------------------
// Ingestion errors
// ---------------------------------------------------------------------------

export class NewsApiHttpError extends AppError {
  constructor(message = "NewsAPI HTTP error") {
    super(message, "NEWSAPI_HTTP_ERROR", 502);
  }
}

export class NewsApiQuotaExceeded extends AppError {
  constructor(message = "NewsAPI daily quota exceeded") {
    super(message, "NEWSAPI_QUOTA_EXCEEDED", 429);
  }
}

export class GdeltHttpError extends AppError {
  constructor(message = "GDELT HTTP error") {
    super(message, "GDELT_HTTP_ERROR", 502);
  }
}

export class RssFetchError extends AppError {
  constructor(message = "RSS feed fetch error") {
    super(message, "RSS_FETCH_ERROR", 502);
  }
}

export class SchemaValidationFailed extends AppError {
  constructor(message = "Schema validation failed") {
    super(message, "SCHEMA_VALIDATION_FAILED", 422);
  }
}

// ---------------------------------------------------------------------------
// Dedup errors
// ---------------------------------------------------------------------------

export class DedupCanonicalConflict extends AppError {
  constructor(message = "Dedup canonical ID conflict") {
    super(message, "DEDUP_CANONICAL_CONFLICT", 409);
  }
}

// ---------------------------------------------------------------------------
// Summarizer errors
// ---------------------------------------------------------------------------

export class SummarizerRetryExhausted extends AppError {
  constructor(message = "Summarizer retry budget exhausted") {
    super(message, "SUMMARIZER_RETRY_EXHAUSTED", 503);
  }
}

export class SummarizerCostCapHit extends AppError {
  constructor(message = "Daily cost cap reached — summarization paused") {
    super(message, "SUMMARIZER_COST_CAP_HIT", 503);
  }
}

export class SummarizerClaudeError extends AppError {
  constructor(message = "Claude API error during summarization") {
    super(message, "SUMMARIZER_CLAUDE_ERROR", 502);
  }
}

// ---------------------------------------------------------------------------
// Cost monitor errors
// ---------------------------------------------------------------------------

export class CostCapExceeded extends AppError {
  constructor(message = "Daily cost cap exceeded") {
    super(message, "COST_CAP_EXCEEDED", 503);
  }
}

// ---------------------------------------------------------------------------
// Email delivery errors
// ---------------------------------------------------------------------------

export class EmailDeliveryFailed extends AppError {
  constructor(message = "Email delivery failed") {
    super(message, "EMAIL_DELIVERY_FAILED", 502);
  }
}

export class EmailVendorRateLimited extends AppError {
  constructor(message = "Email vendor rate limited") {
    super(message, "EMAIL_VENDOR_RATE_LIMITED", 429);
  }
}
