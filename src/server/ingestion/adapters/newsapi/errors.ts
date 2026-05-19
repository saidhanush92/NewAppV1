export class NewsApiHttpError extends Error {
  readonly statusCode: number;
  override readonly cause?: unknown;

  constructor(message: string, opts: { statusCode: number; cause?: unknown }) {
    super(message);
    this.name = 'NewsApiHttpError';
    this.statusCode = opts.statusCode;
    this.cause = opts.cause;
  }
}

export class NewsApiQuotaExceeded extends Error {
  readonly shouldAlert: boolean;
  readonly hardStop: boolean;
  readonly dailyLimit: number;
  readonly dailyUsed: number;
  readonly retryAfterSeconds?: number;

  constructor(opts: {
    shouldAlert: boolean;
    hardStop: boolean;
    dailyLimit: number;
    dailyUsed: number;
    retryAfterSeconds?: number;
  }) {
    super('NewsAPI quota exceeded');
    this.name = 'NewsApiQuotaExceeded';
    this.shouldAlert = opts.shouldAlert;
    this.hardStop = opts.hardStop;
    this.dailyLimit = opts.dailyLimit;
    this.dailyUsed = opts.dailyUsed;
    this.retryAfterSeconds = opts.retryAfterSeconds;
  }
}

export class SchemaValidationFailed extends Error {
  readonly issues: string[];

  constructor(message: string, opts: { issues: string[] }) {
    super(message);
    this.name = 'SchemaValidationFailed';
    this.issues = opts.issues;
  }
}
