import { canonicalizeUrl } from './canonicalize';
import type { NewsApiResponse, NormalizedArticle } from './types';

function isValidDate(d: Date): boolean {
  return !isNaN(d.getTime());
}

export function normalize(raw: NewsApiResponse): NormalizedArticle[] {
  const results: NormalizedArticle[] = [];

  for (const article of raw.articles) {
    // Discard missing url
    if (!article.url || article.url.trim() === '') continue;

    // Discard missing title
    if (!article.title || article.title.trim() === '') continue;

    // Discard invalid publishedAt
    if (!article.publishedAt) continue;
    const publishedAt = new Date(article.publishedAt);
    if (!isValidDate(publishedAt)) continue;

    let canonUrl: string;
    try {
      canonUrl = canonicalizeUrl(article.url);
    } catch {
      continue;
    }

    const host = new URL(canonUrl).hostname;

    results.push({
      url: canonUrl,
      title: article.title,
      summary: article.description ?? undefined,
      source: host,
      publishedAt,
      rawSource: 'newsapi',
    });
  }

  return results;
}
