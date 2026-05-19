/**
 * Integration tests — saved-api module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-24        — Right-swipe saves the article (save command + row inserted)
 *   AC-30        — Saved list shows all right-swiped articles newest-first
 *   AC-31        — Removing from Saved is un-save (re-eligible for feed)
 *   AC-32        — Tapping a Saved row opens article detail (list returns articleId)
 *   AC-35        — Settings shows saved-count (count() command)
 *   AC-SAVED-PAGE — Saved list is paginated with cursor (list pagination contract)
 *   FR-SAVED-1   — save/unsave/list/count public API completeness + auth guard
 *
 * Mocking policy:
 *   - NO mock of the module under test.
 *   - Real Postgres via DATABASE_URL (set by CI harness or .env.local).
 *   - auth-session integration: real createSession / readSession through the
 *     seam — these are GREEN and provide requireSessionUserId fixtures.
 *   - saved-store is GREEN; saved-api calls it as a dependency; no mock.
 *   - No HTTP mocks: tests call the public API functions directly.
 *
 * RED phase: saved-api/index.ts exports only `export {}`. All imports will
 * fail at resolution time until the implementation is written. Tests are
 * intentionally structured so they can only pass once the full implementation
 * exists.
 *
 * Test environment: vitest (node), DATABASE_URL required.
 */

import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
} from "vitest";
import { randomUUID } from "node:crypto";

// ---------------------------------------------------------------------------
// Module under test — imports will fail until implementation is written (RED).
// saved-api is the service layer wrapping saved-store + session validation.
// ---------------------------------------------------------------------------
import {
  save,
  unsave,
  list,
  count,
  requireSessionUserId,
  toSavedPage,
  UnauthorizedSavedAccess,
} from "@server/api/saved/index";

// auth-session is GREEN — used to create real session tokens for
// requireSessionUserId fixture coverage.
import { createSession } from "@server/auth/session/index";

// saved-store is GREEN — used to verify DB state directly (no saved-api mock).
import { listByUser } from "@server/stores/saved/index";

import { AlreadySavedError } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------
import { getTestDb, teardownTestDb } from "../helpers/db";

// ---------------------------------------------------------------------------
// Seed helpers
// ---------------------------------------------------------------------------

/** Insert a minimal user and return the generated id. */
async function seedUser(label: string): Promise<string> {
  const db = getTestDb();
  const result = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`saved-api-test-${label}-${Date.now()}@example.com`]
  );
  const row = result.rows[0];
  if (!row) throw new Error("expected user row");
  return row.id;
}

/**
 * Seed an articles row (G7A normalization: FK→articles(id) is now real).
 * Returns the article id.
 */
async function seedArticle(label: string): Promise<string> {
  const id = randomUUID();
  await getTestDb().query(
    `INSERT INTO articles
       (id, url, canonical_url, title, body_excerpt, published_at,
        source, topic, raw_source, additional_sources, dedup_status,
        summary, summary_failed)
     VALUES
       ($1, $2, $2, $3, 'Test body excerpt.', NOW(),
        'TestSource', 'saved-api-test-topic', 'test', '{}', 'canonical',
        $4, false)
     ON CONFLICT (id) DO NOTHING`,
    [id, `https://test.example/${label}/${id}`, `saved-api ${label}`, `Summary for ${label}`]
  );
  return id;
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

let testUserId: string;
let secondUserId: string;

beforeAll(async () => {
  testUserId = await seedUser("primary");
  secondUserId = await seedUser("secondary");
});

afterAll(async () => {
  const db = getTestDb();
  // Clean up test data — order matters for FK constraints.
  await db.query(
    `DELETE FROM saved_articles WHERE user_id IN ($1, $2)`,
    [testUserId, secondUserId]
  );
  await db.query(
    `DELETE FROM sessions WHERE user_id IN ($1, $2)`,
    [testUserId, secondUserId]
  );
  await db.query(
    `DELETE FROM users WHERE id IN ($1, $2)`,
    [testUserId, secondUserId]
  );
  await teardownTestDb();
});

afterEach(async () => {
  // Remove saved_articles between tests so state does not leak.
  const db = getTestDb();
  await db.query(
    `DELETE FROM saved_articles WHERE user_id IN ($1, $2)`,
    [testUserId, secondUserId]
  );
});

// ---------------------------------------------------------------------------
// AC-24 — Right-swipe saves the article
// A call to save(articleId) inserts a row into saved_articles for the
// authenticated user and returns without error on first call.
// ---------------------------------------------------------------------------

describe("AC-24 — save() inserts a saved_articles row for the user", () => {
  it("save() resolves without error when the article has not been saved before", async () => {
    // Arrange
    const articleId = await seedArticle("ac24-first-save");

    // Act + Assert — must resolve; not throw
    await expect(save(testUserId, articleId)).resolves.not.toThrow();
  });

  it("save() causes the article to appear in the user's saved list immediately", async () => {
    // Arrange
    const articleId = await seedArticle("ac24-list-visible");

    // Act
    await save(testUserId, articleId);

    // Assert — verify via saved-store (real DB)
    const page = await listByUser(testUserId, { limit: 20 });
    const savedIds = page.items.map((i) => i.articleId);
    expect(savedIds).toContain(articleId);
  });

  it("save() for an article already saved throws AlreadySavedError (duplicate guard)", async () => {
    // Arrange
    const articleId = await seedArticle("ac24-duplicate");
    await save(testUserId, articleId);

    // Act + Assert — second save must be rejected
    await expect(save(testUserId, articleId)).rejects.toThrow(AlreadySavedError);
  });

  it("save() is scoped per user — saving by user A does not appear in user B's list", async () => {
    // Arrange
    const articleId = await seedArticle("ac24-user-scoped");

    // Act — only user A saves
    await save(testUserId, articleId);

    // Assert — user B's list is empty
    const page = await listByUser(secondUserId, { limit: 20 });
    const savedIds = page.items.map((i) => i.articleId);
    expect(savedIds).not.toContain(articleId);
  });

  it("save() records a saved_at timestamp that is within 5 seconds of the current time", async () => {
    // Arrange
    const beforeMs = Date.now();
    const articleId = await seedArticle("ac24-timestamp");

    // Act
    await save(testUserId, articleId);
    const afterMs = Date.now();

    // Assert — savedAt is within the expected window
    const page = await listByUser(testUserId, { limit: 20 });
    const item = page.items.find((i) => i.articleId === articleId);
    expect(item).toBeDefined();
    if (!item) throw new Error("unreachable");
    const savedAtMs = new Date(item.savedAt).getTime();
    expect(savedAtMs).toBeGreaterThanOrEqual(beforeMs - 5_000);
    expect(savedAtMs).toBeLessThanOrEqual(afterMs + 5_000);
  });
});

// ---------------------------------------------------------------------------
// AC-30 — Saved list shows all right-swiped articles newest-first
// ---------------------------------------------------------------------------

describe("AC-30 — list() returns saved articles ordered by saved_at DESC", () => {
  it("list() returns all saved articles when fewer than the page limit exist", async () => {
    // Arrange — save 3 articles
    const ids = await Promise.all([
      seedArticle("ac30-a"),
      seedArticle("ac30-b"),
      seedArticle("ac30-c"),
    ]);
    for (const id of ids) {
      await save(testUserId, id);
    }

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — all 3 items present
    expect(page.items.length).toBe(3);
    const returnedIds = page.items.map((i) => i.articleId);
    for (const id of ids) {
      expect(returnedIds).toContain(id);
    }
  });

  it("list() returns items ordered newest-first (saved_at DESC)", async () => {
    // Arrange — save articles with an explicit ordering gap
    const db = getTestDb();
    const firstArticleId = await seedArticle("ac30-order-first");
    const secondArticleId = await seedArticle("ac30-order-second");

    await db.query(
      `INSERT INTO saved_articles (user_id, article_id, saved_at)
       VALUES ($1, $2, NOW() - interval '10 minutes')`,
      [testUserId, firstArticleId]
    );
    await db.query(
      `INSERT INTO saved_articles (user_id, article_id, saved_at)
       VALUES ($1, $2, NOW() - interval '1 minute')`,
      [testUserId, secondArticleId]
    );

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — second (more recently saved) article comes first
    expect(page.items[0]?.articleId).toBe(secondArticleId);
    expect(page.items[1]?.articleId).toBe(firstArticleId);
  });

  it("list() returns an empty items array and null nextCursor when the user has no saved articles", async () => {
    // Arrange — secondUserId has no saved articles

    // Act
    const page = await list(secondUserId, { limit: 20 });

    // Assert
    expect(page.items).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });

  it("list() items each expose an articleId and a savedAt ISO timestamp string", async () => {
    // Arrange
    const articleId = await seedArticle("ac30-shape");
    await save(testUserId, articleId);

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — item shape matches SavedArticle interface
    expect(page.items.length).toBeGreaterThanOrEqual(1);
    const item = page.items.find((i) => i.articleId === articleId);
    expect(item).toBeDefined();
    if (!item) throw new Error("unreachable");
    expect(typeof item.articleId).toBe("string");
    // savedAt must be a parseable ISO date string
    expect(Number.isNaN(new Date(item.savedAt).getTime())).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// AC-31 — Removing from Saved is un-save (article becomes re-eligible)
// ---------------------------------------------------------------------------

describe("AC-31 — unsave() removes the row and makes the article feed-eligible again", () => {
  it("unsave() causes the article to disappear from the user's saved list", async () => {
    // Arrange
    const articleId = await seedArticle("ac31-remove");
    await save(testUserId, articleId);
    const before = await listByUser(testUserId, { limit: 20 });
    expect(before.items.map((i) => i.articleId)).toContain(articleId);

    // Act
    await unsave(testUserId, articleId);

    // Assert
    const after = await listByUser(testUserId, { limit: 20 });
    expect(after.items.map((i) => i.articleId)).not.toContain(articleId);
  });

  it("unsave() is idempotent — calling it on a non-saved article does not throw", async () => {
    // Arrange — article was never saved
    const articleId = await seedArticle("ac31-idempotent");

    // Act + Assert — must not throw
    await expect(unsave(testUserId, articleId)).resolves.not.toThrow();
  });

  it("unsave() does not affect a different user's saved copy of the same article", async () => {
    // Arrange — both users save the same article
    const articleId = await seedArticle("ac31-isolation");
    await save(testUserId, articleId);
    await save(secondUserId, articleId);

    // Act — only primary user un-saves
    await unsave(testUserId, articleId);

    // Assert — secondary user's copy is still present
    const page = await listByUser(secondUserId, { limit: 20 });
    expect(page.items.map((i) => i.articleId)).toContain(articleId);
  });

  it("after unsave(), the article is no longer counted in count() for that user", async () => {
    // Arrange
    const articleId = await seedArticle("ac31-count-after");
    await save(testUserId, articleId);
    const before = await count(testUserId);

    // Act
    await unsave(testUserId, articleId);

    // Assert
    const after = await count(testUserId);
    expect(after).toBe(before - 1);
  });
});

// ---------------------------------------------------------------------------
// AC-32 — Tapping a Saved row opens article detail
// The API contract: list() returns rows with articleId that the UI uses to
// navigate to /article/:id. This test verifies the contract is preserved.
// ---------------------------------------------------------------------------

describe("AC-32 — list() returns articleId so the UI can navigate to /article/:id", () => {
  it("each item in list() has an articleId matching the original seeded article id", async () => {
    // Arrange
    const articleId = await seedArticle("ac32-nav");
    await save(testUserId, articleId);

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — the returned articleId is the exact same value used to save
    const item = page.items.find((i) => i.articleId === articleId);
    expect(item?.articleId).toBe(articleId);
  });

  it("list() preserves articleId fidelity across multiple saved items (no id truncation or transformation)", async () => {
    // Arrange — save 3 known articles
    const articleIds = await Promise.all([
      seedArticle("ac32-multi-a"),
      seedArticle("ac32-multi-b"),
      seedArticle("ac32-multi-c"),
    ]);
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — every seeded id appears verbatim in the result
    const returnedIds = page.items.map((i) => i.articleId);
    for (const id of articleIds) {
      expect(returnedIds).toContain(id);
    }
  });
});

// ---------------------------------------------------------------------------
// AC-35 — Settings shows email, saved-count, and editable topics
// saved-api's count() command is the data provider for the "12 saved articles"
// display on the Settings page.
// ---------------------------------------------------------------------------

describe("AC-35 — count() returns the correct saved article count for display in Settings", () => {
  it("count() returns 0 when the user has no saved articles", async () => {
    // Arrange — secondUserId has no saved articles after afterEach clean-up

    // Act
    const total = await count(secondUserId);

    // Assert
    expect(total).toBe(0);
  });

  it("count() returns the exact number of articles the user has saved", async () => {
    // Arrange — save exactly 5 articles
    const articleIds = await Promise.all(
      Array.from({ length: 5 }, (_, i) => seedArticle(`ac35-count-${i}`))
    );
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act
    const total = await count(testUserId);

    // Assert
    expect(total).toBe(5);
  });

  it("count() increments by 1 each time save() is called with a new article", async () => {
    // Arrange
    const countBefore = await count(testUserId);

    const newArticleId = await seedArticle("ac35-increment");
    await save(testUserId, newArticleId);

    // Act
    const countAfter = await count(testUserId);

    // Assert
    expect(countAfter).toBe(countBefore + 1);
  });

  it("count() decrements by 1 after unsave() removes an article", async () => {
    // Arrange
    const articleId = await seedArticle("ac35-decrement");
    await save(testUserId, articleId);
    const countWithSave = await count(testUserId);

    // Act
    await unsave(testUserId, articleId);
    const countAfterUnsave = await count(testUserId);

    // Assert
    expect(countAfterUnsave).toBe(countWithSave - 1);
  });
});

// ---------------------------------------------------------------------------
// AC-SAVED-PAGE — Saved list is virtualized with pagination
// list() supports cursor-based pagination: limit=20 per page, nextCursor
// is non-null when more items exist, null when the last page is reached.
// ---------------------------------------------------------------------------

describe("AC-SAVED-PAGE — list() supports cursor-based pagination with 20 items per page", () => {
  it("list() with limit=20 and no cursor returns at most 20 items", async () => {
    // Arrange — save 25 articles
    const articleIds = await Promise.all(
      Array.from({ length: 25 }, (_, i) => seedArticle(`ac-saved-page-${i}`))
    );
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act
    const page = await list(testUserId, { limit: 20 });

    // Assert — first page is capped at 20
    expect(page.items.length).toBe(20);
  });

  it("list() returns a non-null nextCursor when more items exist beyond the page", async () => {
    // Arrange — 25 articles already saved by previous test's afterEach cleanup
    // Re-seed 25 items.
    const articleIds = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        seedArticle(`ac-saved-page-cursor-${i}`)
      )
    );
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act
    const firstPage = await list(testUserId, { limit: 20 });

    // Assert — a cursor exists because there are 5 more items
    expect(firstPage.nextCursor).not.toBeNull();
  });

  it("list() with a cursor returns the next page and has null nextCursor on the last page", async () => {
    // Arrange — save exactly 25 articles
    const articleIds = await Promise.all(
      Array.from({ length: 25 }, (_, i) =>
        seedArticle(`ac-saved-page-last-${i}`)
      )
    );
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act — fetch page 1 then page 2
    const firstPage = await list(testUserId, { limit: 20 });
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await list(testUserId, {
      cursor: firstPage.nextCursor as string,
      limit: 20,
    });

    // Assert — second page has the remaining 5 items; no further cursor
    expect(secondPage.items.length).toBe(5);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("paginating through all pages yields the complete set of saved articles without duplicates", async () => {
    // Arrange — save exactly 22 articles
    const articleIds = await Promise.all(
      Array.from({ length: 22 }, (_, i) =>
        seedArticle(`ac-saved-page-dedup-${i}`)
      )
    );
    for (const id of articleIds) {
      await save(testUserId, id);
    }

    // Act — paginate until no cursor
    const collectedIds: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await list(testUserId, { cursor: cursor ?? undefined, limit: 20 });
      collectedIds.push(...page.items.map((i) => i.articleId));
      cursor = page.nextCursor;
    } while (cursor !== null);

    // Assert — all 22 unique ids collected; no duplicates
    const uniqueIds = new Set(collectedIds);
    expect(uniqueIds.size).toBe(22);
    for (const id of articleIds) {
      expect(uniqueIds.has(id)).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// FR-SAVED-1 — Public API completeness + auth guard
// requireSessionUserId must throw UnauthorizedSavedAccess on invalid/missing
// cookie. The real auth-session module is used for valid token fixtures.
// ---------------------------------------------------------------------------

describe("FR-SAVED-1 — requireSessionUserId enforces authentication boundary", () => {
  it("requireSessionUserId returns the userId for a valid active session cookie", async () => {
    // Arrange — create a real session for testUserId
    const cookie = await createSession(testUserId);

    // Act
    const userId = await requireSessionUserId(cookie.value);

    // Assert — the extracted userId matches the seeded user
    expect(userId).toBe(testUserId);
  });

  it("requireSessionUserId throws UnauthorizedSavedAccess for an empty string cookie", async () => {
    // Arrange — empty cookie signals no auth header / cookie

    // Act + Assert
    await expect(requireSessionUserId("")).rejects.toThrow(
      UnauthorizedSavedAccess
    );
  });

  it("requireSessionUserId throws UnauthorizedSavedAccess for a completely unknown cookie token", async () => {
    // Arrange — well-formed UUID that was never persisted
    const fakeCookie = randomUUID();

    // Act + Assert
    await expect(requireSessionUserId(fakeCookie)).rejects.toThrow(
      UnauthorizedSavedAccess
    );
  });

  it("requireSessionUserId throws UnauthorizedSavedAccess for a garbage (non-UUID) string", async () => {
    // Arrange
    const garbageCookie = "not-a-valid-session-token-at-all";

    // Act + Assert
    await expect(requireSessionUserId(garbageCookie)).rejects.toThrow(
      UnauthorizedSavedAccess
    );
  });

  it("UnauthorizedSavedAccess exported from saved-api has statusHint 401 (API layer contract)", () => {
    // Arrange
    const err = new UnauthorizedSavedAccess();

    // Assert — correct HTTP status hint so route handlers can derive 401 responses
    expect(err.statusHint).toBe(401);
    expect(err.code).toBe("UNAUTHORIZED_SAVED_ACCESS");
  });
});

// ---------------------------------------------------------------------------
// toSavedPage helper — pure function contract
// Converts raw SavedRow[] into a SavedPage with optional cursor stamping.
// ---------------------------------------------------------------------------

describe("FR-SAVED-1 — toSavedPage converts raw rows to a SavedPage shape", () => {
  it("toSavedPage with no cursor produces a page with all items and null nextCursor", () => {
    // Arrange
    const rows = [
      { articleId: "art-1", savedAt: new Date().toISOString() },
      { articleId: "art-2", savedAt: new Date().toISOString() },
    ];

    // Act
    const page = toSavedPage(rows);

    // Assert
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeNull();
  });

  it("toSavedPage with a cursor string propagates the cursor to nextCursor", () => {
    // Arrange
    const rows = [
      { articleId: "art-3", savedAt: new Date().toISOString() },
    ];
    const cursor = "some-opaque-cursor-string";

    // Act
    const page = toSavedPage(rows, cursor);

    // Assert
    expect(page.nextCursor).toBe(cursor);
    expect(page.items[0]?.articleId).toBe("art-3");
  });

  it("toSavedPage with an empty rows array returns empty items and null nextCursor", () => {
    // Act
    const page = toSavedPage([]);

    // Assert
    expect(page.items).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });

  it("toSavedPage preserves the savedAt value from each row verbatim", () => {
    // Arrange
    const now = new Date().toISOString();
    const rows = [{ articleId: "art-4", savedAt: now }];

    // Act
    const page = toSavedPage(rows);

    // Assert
    expect(page.items[0]?.savedAt).toBe(now);
  });
});

// ---------------------------------------------------------------------------
// AC-24 + AC-30 + AC-31 — Full vertical slice: save → list → unsave → re-eligible
// ---------------------------------------------------------------------------

describe("AC-24 + AC-30 + AC-31 — full saved-article lifecycle (reference vertical slice)", () => {
  it("completes the save → list → unsave → verify-removed cycle end-to-end", async () => {
    // Step 1 (AC-24): save article via right-swipe simulation
    const articleId = await seedArticle("vertical-slice-lifecycle");
    await save(testUserId, articleId);

    // Step 2 (AC-30): article appears in list, ordered newest-first
    const pageAfterSave = await list(testUserId, { limit: 20 });
    const idsAfterSave = pageAfterSave.items.map((i) => i.articleId);
    expect(idsAfterSave).toContain(articleId);
    // savedAt field present and parseable
    const savedItem = pageAfterSave.items.find((i) => i.articleId === articleId);
    expect(savedItem).toBeDefined();
    if (!savedItem) throw new Error("unreachable");
    expect(Number.isNaN(new Date(savedItem.savedAt).getTime())).toBe(false);

    // Step 3 (AC-35): count reflects the saved article
    const savedCount = await count(testUserId);
    expect(savedCount).toBeGreaterThanOrEqual(1);

    // Step 4 (AC-31): user removes the item via the Saved-list remove control
    await unsave(testUserId, articleId);

    // Step 5 (AC-31): article no longer appears in the list
    const pageAfterUnsave = await list(testUserId, { limit: 20 });
    expect(pageAfterUnsave.items.map((i) => i.articleId)).not.toContain(
      articleId
    );

    // Step 6 (AC-31): count has decremented
    const countAfterUnsave = await count(testUserId);
    expect(countAfterUnsave).toBe(savedCount - 1);
  });
});
