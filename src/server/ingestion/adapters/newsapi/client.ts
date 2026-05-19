import { NewsApiHttpError, NewsApiQuotaExceeded, SchemaValidationFailed } from './errors';
import { parseNewsApiResponse } from './schema';
import type { NewsApiResponse } from './types';

const BASE_URL = 'https://newsapi.org/v2/everything';
const STALE_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000;
const FREE_TIER_LIMIT = 100;
const ALERT_PCT = 0.8;
const HARD_STOP_PCT = 0.95;

function getApiKey(): string {
  const key = process.env['NEWSAPI_KEY'];
  if (!key) {
    throw new Error('NEWSAPI_KEY environment variable is not set');
  }
  return key;
}

function buildQuotaError(
  headers: { get: (k: string) => string | null },
  bodyCode?: string,
): NewsApiQuotaExceeded {
  const limitHeader = headers.get('x-api-key-limit');
  const usedHeader = headers.get('x-api-key-requests');
  const retryHeader = headers.get('retry-after');

  const dailyLimit = limitHeader !== null ? parseInt(limitHeader, 10) : FREE_TIER_LIMIT;
  const dailyUsed = usedHeader !== null ? parseInt(usedHeader, 10) : dailyLimit;

  const pct = dailyUsed / dailyLimit;
  const hardStop = pct >= HARD_STOP_PCT;
  const shouldAlert = pct >= ALERT_PCT || hardStop;

  // When no usage header present but we know quota was exceeded, treat as hard stop sentinel
  const effectiveDailyUsed =
    usedHeader === null && bodyCode === 'rateLimited' ? Math.ceil(dailyLimit * HARD_STOP_PCT) : dailyUsed;
  const effectivePct = effectiveDailyUsed / dailyLimit;

  const retryAfterSeconds =
    retryHeader !== null ? parseInt(retryHeader, 10) : undefined;

  return new NewsApiQuotaExceeded({
    shouldAlert: effectivePct >= ALERT_PCT || hardStop || shouldAlert,
    hardStop: effectivePct >= HARD_STOP_PCT || hardStop,
    dailyLimit,
    dailyUsed: effectiveDailyUsed,
    retryAfterSeconds,
  });
}

export async function fetchFromNewsApi(since: Date): Promise<{
  response: NewsApiResponse;
  droppedStale: number;
}> {
  const apiKey = getApiKey();
  const fromParam = since.toISOString().slice(0, 10);
  const url =
    `${BASE_URL}?q=technology&from=${fromParam}&sortBy=publishedAt&pageSize=100&apiKey=${apiKey}`;

  let res: Response;
  try {
    res = await fetch(url);
  } catch (err: unknown) {
    throw new NewsApiHttpError('Network error calling NewsAPI', {
      statusCode: 0,
      cause: err,
    });
  }

  // Handle 429 before checking ok
  if (res.status === 429) {
    let bodyCode: string | undefined;
    try {
      const body = await res.json() as Record<string, unknown>;
      bodyCode = typeof body['code'] === 'string' ? body['code'] : undefined;
    } catch {
      // ignore parse errors
    }
    throw buildQuotaError(res.headers, bodyCode);
  }

  if (!res.ok) {
    throw new NewsApiHttpError(`NewsAPI responded with status ${res.status}`, {
      statusCode: res.status,
    });
  }

  let rawBody: unknown;
  try {
    rawBody = await res.json();
  } catch (err: unknown) {
    throw new SchemaValidationFailed('Failed to parse NewsAPI response as JSON', {
      issues: [err instanceof Error ? err.message : 'JSON parse error'],
    });
  }

  // Check for soft rate-limit (200 with code: rateLimited)
  if (
    typeof rawBody === 'object' &&
    rawBody !== null &&
    (rawBody as Record<string, unknown>)['code'] === 'rateLimited'
  ) {
    throw buildQuotaError(res.headers, 'rateLimited');
  }

  const parsed = parseNewsApiResponse(rawBody);

  // Filter stale articles before normalization
  const now = Date.now();
  let droppedStale = 0;
  const freshArticles = parsed.articles.filter((a) => {
    if (!a.publishedAt) return true; // let normalize handle invalid dates
    const d = new Date(a.publishedAt);
    if (isNaN(d.getTime())) return true; // let normalize handle
    if (now - d.getTime() > STALE_THRESHOLD_MS) {
      droppedStale++;
      return false;
    }
    return true;
  });

  return {
    response: { ...parsed, articles: freshArticles },
    droppedStale,
  };
}
