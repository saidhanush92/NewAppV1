import type { NewsApiResponse } from './types';
import { SchemaValidationFailed } from './errors';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function parseNewsApiResponse(raw: unknown): NewsApiResponse {
  const issues: string[] = [];

  if (!isRecord(raw)) {
    throw new SchemaValidationFailed('Response is not an object', {
      issues: ['root must be an object'],
    });
  }

  if (typeof raw['status'] !== 'string') {
    issues.push('status must be a string');
  }

  if (!Array.isArray(raw['articles'])) {
    issues.push('articles must be an array');
  }

  if (issues.length > 0) {
    throw new SchemaValidationFailed('NewsAPI response failed schema validation', { issues });
  }

  const articles = (raw['articles'] as unknown[]).map((a) => {
    if (!isRecord(a)) return null;
    return {
      source: isRecord(a['source'])
        ? {
            id: typeof a['source']['id'] === 'string' ? a['source']['id'] : null,
            name: typeof a['source']['name'] === 'string' ? a['source']['name'] : '',
          }
        : { id: null, name: '' },
      author: typeof a['author'] === 'string' ? a['author'] : null,
      title: typeof a['title'] === 'string' ? a['title'] : null,
      description: typeof a['description'] === 'string' ? a['description'] : null,
      url: typeof a['url'] === 'string' ? a['url'] : null,
      urlToImage: typeof a['urlToImage'] === 'string' ? a['urlToImage'] : null,
      publishedAt: typeof a['publishedAt'] === 'string' ? a['publishedAt'] : null,
      content: typeof a['content'] === 'string' ? a['content'] : null,
    };
  }).filter((a): a is NonNullable<typeof a> => a !== null);

  return {
    status: raw['status'] as string,
    totalResults: typeof raw['totalResults'] === 'number' ? raw['totalResults'] : undefined,
    articles,
    code: typeof raw['code'] === 'string' ? raw['code'] : undefined,
    message: typeof raw['message'] === 'string' ? raw['message'] : undefined,
  };
}
