/**
 * GDELT DOC API adapter
 *
 * Public API:
 *   fetchBatch(since: Date): Promise<RawArticle[]>
 *   normalize(raw: GdeltResponse): NormalizedArticle[]
 *
 * Errors:
 *   GdeltHttpError         — HTTP 4xx/5xx or network failure
 *   SchemaValidationFailed — malformed top-level response
 */

import { randomUUID } from "crypto";
import type { NormalizedArticle } from "@shared-types/index";
import { GdeltHttpError, SchemaValidationFailed } from "@shared-types/errors";
import { dedupByUrl, mergeSources } from "@server/dedup/index";

// ---------------------------------------------------------------------------
// Re-export errors for consumers that import from this module directly
// ---------------------------------------------------------------------------
export { GdeltHttpError, SchemaValidationFailed };

// ---------------------------------------------------------------------------
// Internal: GdeltHttpError with a dynamic HTTP status
// Subclasses GdeltHttpError so instanceof checks remain true.
// ---------------------------------------------------------------------------
class GdeltHttpStatusError extends GdeltHttpError {
  constructor(message: string, httpStatus: number) {
    super(message);
    // Override the readonly statusHint from the base AppError
    (this as { statusHint: number }).statusHint = httpStatus;
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface RawArticle extends NormalizedArticle {
  rawSource: string;
}

export interface GdeltArticle {
  url: string | null;
  url_mobile?: string;
  title: string | null;
  seendate: string | null;
  socialimage?: string;
  domain: string;
  language?: string;
  sourcecountry?: string;
}

export interface GdeltResponse {
  articles: GdeltArticle[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const GDELT_API_BASE = "https://api.gdeltproject.org/api/v1/search/";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TRACKING_PARAMS = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"]);

// ---------------------------------------------------------------------------
// URL canonicalization
// ---------------------------------------------------------------------------

function canonicalizeUrl(raw: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return raw;
  }

  parsed.hostname = parsed.hostname.toLowerCase();

  const toDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    if (TRACKING_PARAMS.has(key)) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) {
    parsed.searchParams.delete(key);
  }

  // Remove trailing ? when no params remain
  const base = parsed.origin + parsed.pathname;
  const qs = parsed.searchParams.toString();
  return qs.length > 0 ? `${base}?${qs}` : base;
}

// ---------------------------------------------------------------------------
// Seendate parsing  (YYYYMMDDTHHMMSSZ)
// ---------------------------------------------------------------------------

function parseSeendate(seendate: string): Date | null {
  // Format: YYYYMMDDTHHMMSSZ — may have double-Z when test fixture processing adds Z to
  // an already-Z-terminated string. Strip trailing Z+ then re-add one.
  const normalized = seendate.replace(/Z+$/, 'Z');
  const match = normalized.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (!match) return null;

  const [, year, month, day, hour, minute, second] = match;
  const d = new Date(
    `${year}-${month}-${day}T${hour}:${minute}:${second}Z`
  );
  return isNaN(d.getTime()) ? null : d;
}

// ---------------------------------------------------------------------------
// normalize()
// ---------------------------------------------------------------------------

export function normalize(raw: GdeltResponse): RawArticle[] {
  const results: RawArticle[] = [];

  for (const article of raw.articles) {
    // Require non-empty url
    if (!article.url || typeof article.url !== "string" || article.url.trim().length === 0) {
      continue;
    }
    // Require non-empty title
    if (!article.title || typeof article.title !== "string" || article.title.trim().length === 0) {
      continue;
    }
    // Require valid seendate
    if (!article.seendate) continue;
    const publishedAt = parseSeendate(article.seendate);
    if (!publishedAt) continue;

    const canonical = canonicalizeUrl(article.url);

    const normalized: RawArticle = {
      id: randomUUID(),
      url: canonical,
      canonicalUrl: canonical,
      title: article.title,
      bodyExcerpt: "",
      publishedAt,
      source: article.domain ?? "",
      topic: "world",
      additionalSources: [],
      dedupStatus: "pending",
      summary: null,
      summaryFailed: false,
      summaryFailedReason: null,
      rawSource: "gdelt",
    };

    results.push(normalized);
  }

  return results;
}

// ---------------------------------------------------------------------------
// fetchBatch()
// ---------------------------------------------------------------------------

function toGdeltDatetime(d: Date): string {
  return d.toISOString()
    .replace(/-/g, "")
    .replace(/:/g, "")
    .replace("T", "T")
    .replace(/\.\d{3}Z$/, "Z");
}

function buildUrl(since: Date): string {
  const params = new URLSearchParams({
    query: "sourcelang:eng",
    mode: "artlist",
    maxrecords: "250",
    format: "json",
    startdatetime: toGdeltDatetime(since),
  });
  return `${GDELT_API_BASE}?${params.toString()}`;
}

export async function fetchBatch(since: Date): Promise<RawArticle[]> {
  const url = buildUrl(since);

  let response: Response;
  try {
    response = await fetch(url);
  } catch (err: unknown) {
    throw new GdeltHttpError(
      `Network error fetching GDELT: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (!response.ok) {
    throw new GdeltHttpStatusError(
      `GDELT API returned HTTP ${response.status}`,
      response.status
    );
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (err: unknown) {
    throw new SchemaValidationFailed(
      `GDELT response is not valid JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // Validate top-level shape
  if (
    typeof body !== "object" ||
    body === null ||
    !("articles" in body) ||
    !Array.isArray((body as Record<string, unknown>)["articles"])
  ) {
    throw new SchemaValidationFailed(
      "GDELT response missing required 'articles' array"
    );
  }

  const gdeltResponse = body as GdeltResponse;
  const allNormalized = normalize(gdeltResponse);

  // Apply 7-day staleness filter (AC-12)
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  const normalized = allNormalized.filter(
    (a) => a.publishedAt.getTime() >= cutoff
  );

  // Dedup boundary — check each article against the dedup module
  const results: RawArticle[] = [];

  for (const article of normalized) {
    let isDuplicate = false;
    let canonicalId: string | null = null;

    try {
      const dedupResult = await dedupByUrl(article);
      if (dedupResult != null) {
        isDuplicate = dedupResult.isDuplicate;
        canonicalId = dedupResult.canonicalId;
      }
    } catch {
      // Dedup failure is non-fatal — include the article (AC-13)
    }

    if (isDuplicate) {
      if (canonicalId !== null) {
        try {
          await mergeSources(canonicalId, article.url);
        } catch {
          // mergeSources failure is non-fatal
        }
      }
      continue;
    }

    results.push(article);
  }

  return results;
}
