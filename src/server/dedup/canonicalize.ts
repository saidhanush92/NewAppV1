/**
 * URL canonicalization for dedup module.
 * Invariants:
 *   - Strip utm_*, fbclid, gclid query params
 *   - Normalize scheme to https
 *   - Normalize host to lowercase
 *   - Strip trailing slash from pathname (unless root path)
 */

const TRACKING_PARAM_PREFIXES = ["utm_"];
const TRACKING_PARAMS_EXACT = new Set(["fbclid", "gclid"]);

/**
 * Returns a canonical form of the given URL string.
 * Throws if the input is not a parseable URL.
 */
export function canonicalizeUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);

  // Normalize scheme to https
  parsed.protocol = "https:";

  // Normalize host to lowercase
  parsed.hostname = parsed.hostname.toLowerCase();

  // Strip tracking query params
  const keysToDelete: string[] = [];
  for (const key of parsed.searchParams.keys()) {
    const isTrackingPrefix = TRACKING_PARAM_PREFIXES.some((p) =>
      key.startsWith(p)
    );
    if (isTrackingPrefix || TRACKING_PARAMS_EXACT.has(key)) {
      keysToDelete.push(key);
    }
  }
  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }

  // Strip trailing slash from non-root paths
  if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }

  return parsed.toString();
}
