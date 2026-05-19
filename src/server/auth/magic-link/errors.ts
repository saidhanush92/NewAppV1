/**
 * auth-magic-link error types.
 *
 * Each error carries its own class so callers can use instanceof discrimination
 * without relying on string comparisons.
 */

export class InvalidTokenError extends Error {
  constructor(message = "Token is invalid or does not exist") {
    super(message);
    this.name = "InvalidTokenError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class TokenExpiredError extends Error {
  constructor(message = "Token has expired") {
    super(message);
    this.name = "TokenExpiredError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class TokenAlreadyUsedError extends Error {
  constructor(message = "Token has already been used") {
    super(message);
    this.name = "TokenAlreadyUsedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class RateLimitedError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number, message = "Too many requests — try again later") {
    super(message);
    this.name = "RateLimitedError";
    this.retryAfterMs = retryAfterMs;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class EmailNotAllowlistedError extends Error {
  constructor(message = "Email domain is not permitted") {
    super(message);
    this.name = "EmailNotAllowlistedError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}
