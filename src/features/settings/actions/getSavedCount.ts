/**
 * contract://saved-count (saved-api)
 * Returns the number of articles saved by the current user.
 */

export async function getSavedCount(): Promise<number> {
  const res = await fetch("/api/saved/count");
  if (!res.ok) {
    throw new Error(`getSavedCount failed: ${res.status}`);
  }
  const data = (await res.json()) as { count: number };
  return data.count;
}
