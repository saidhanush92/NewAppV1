import { fetchFromNewsApi } from './client';
import { normalize } from './normalize';
import type { NormalizedArticle } from './types';

export { NewsApiHttpError, NewsApiQuotaExceeded, SchemaValidationFailed } from './errors';
export type { NormalizedArticle, NewsApiResponse } from './types';

export async function fetchBatch(since: Date): Promise<{
  items: NormalizedArticle[];
  droppedStale: number;
  droppedInvalid: number;
}> {
  const { response, droppedStale } = await fetchFromNewsApi(since);

  const beforeNormalize = response.articles.length;
  const items = normalize(response);
  const droppedInvalid = beforeNormalize - items.length;

  return { items, droppedStale, droppedInvalid };
}

export { normalize } from './normalize';
