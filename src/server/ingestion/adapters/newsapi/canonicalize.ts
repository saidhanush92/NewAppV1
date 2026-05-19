const STRIP_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
]);

export function canonicalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  parsed.hostname = parsed.hostname.toLowerCase();

  const toDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    if (STRIP_PARAMS.has(key)) {
      toDelete.push(key);
    }
  }
  for (const key of toDelete) {
    parsed.searchParams.delete(key);
  }

  // Remove trailing ? when no query params remain
  let result = parsed.toString();
  if (parsed.searchParams.size === 0 && result.endsWith('?')) {
    result = result.slice(0, -1);
  }
  return result;
}
