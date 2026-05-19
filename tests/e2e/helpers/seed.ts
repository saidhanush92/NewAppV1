/**
 * Playwright DB seed helper — direct SQL via pg.
 *
 * Requires DATABASE_URL in the environment (Playwright passes through host env).
 * Seeds:
 *   - user prefs: marks user onboarded with the given topic in topics jsonb
 *   - 5 articles in the given topic, fresh published_at, valid summary
 *
 * Returns the seeded article ids so specs can navigate to /article/<id>.
 */
import { Client } from "pg";

export interface SeedResult {
  topic: string;
  articleIds: string[];
}

export async function seedFeed(
  userId: string,
  topic: string = "tech",
  articleCount: number = 5
): Promise<SeedResult> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("[seed] DATABASE_URL not set — Playwright env not forwarding it");
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    // Mark user as onboarded with the given topic
    await client.query(
      `UPDATE users
         SET topics = $2::jsonb,
             onboarded_at = COALESCE(onboarded_at, NOW())
       WHERE id = $1`,
      [userId, JSON.stringify([topic])]
    );

    const articleIds: string[] = [];
    for (let i = 0; i < articleCount; i++) {
      const seed = `${userId}-${topic}-${i}-${Date.now()}`;
      const res = await client.query<{ id: string }>(
        `INSERT INTO articles (
           url, canonical_url, title, body_excerpt, published_at,
           source, topic, raw_source, dedup_status, summary, summary_failed
         ) VALUES (
           $1, $2, $3, $4, NOW() - ($5 || ' minutes')::interval,
           'e2e-source', $6, 'e2e', 'canonical', $7, false
         )
         RETURNING id`,
        [
          `https://e2e.test/articles/${seed}`,
          `https://e2e.test/articles/${seed}`,
          `E2E Article ${i} — ${topic}`,
          `Body excerpt for e2e article ${i}`,
          String(i),
          topic,
          `E2E summary for article ${i}. This is the summary body.`,
        ]
      );
      const id = res.rows[0]?.id;
      if (id) articleIds.push(id);
    }

    return { topic, articleIds };
  } finally {
    await client.end();
  }
}

/**
 * Best-effort cleanup of e2e-source articles for the given user.
 * Called between specs to keep deck state stable.
 */
export async function clearFeedFor(userId: string): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return;
  const client = new Client({ connectionString });
  await client.connect();
  try {
    // Clear user-specific swipe state first (FKs)
    await client.query(`DELETE FROM saved_articles WHERE user_id = $1`, [userId]).catch(() => {});
    await client.query(`DELETE FROM dismissed_articles WHERE user_id = $1`, [userId]).catch(() => {});
    await client.query(`DELETE FROM swipe_events WHERE user_id = $1`, [userId]).catch(() => {});
    await client.query(`DELETE FROM articles WHERE source = 'e2e-source'`).catch(() => {});
  } finally {
    await client.end();
  }
}
