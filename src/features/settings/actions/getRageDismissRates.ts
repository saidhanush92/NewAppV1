/**
 * contract://rage-dismiss-aggregate (feed-api)
 * Returns rage-dismiss rates per topic for the current user.
 */
import type { TopicRageRate } from "@shared-types";

export async function getRageDismissRates(): Promise<TopicRageRate[]> {
  const res = await fetch("/api/feed/rage-dismiss-rates");
  if (!res.ok) {
    throw new Error(`getRageDismissRates failed: ${res.status}`);
  }
  return res.json() as Promise<TopicRageRate[]>;
}
