/**
 * Integration tests — saved-store module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-24 — User can save an article; duplicate save is idempotent or raises AlreadySavedError
 *   AC-30 — User can unsave an article; saved list reflects the removal
 *   AC-31 — listByUser returns a cursor-paginated SavedPage of saved articles
 *   AC-35 — getSavedIds + count return correct aggregate data for a user
 *
 * Mocking policy:
 *   - NO mock of the module under test.
 *   - NO mock of the database — tests run against real Postgres via DATABASE_URL.
 *   - No HTTP or timer mocks needed for these flows.
 *   - DATABASE_URL must be set in the test environment (.env.local or CI secret).
 *
 * Test environment: vitest (node), no jsdom needed.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { randomUUID } from "node:crypto";

// Public API surface — imported from the module's public index.
// These imports will FAIL until an implementation exists: RED phase.
import {
  save,
  unsave,
  listByUser,
  getSavedIds,
  count,
} from "@server/stores/saved/index";

import { AlreadySavedError } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB helpers — connect to the real Postgres used by the harness.
// ---------------------------------------------------------------------------
import { getTestDb, teardownTestDb } from "../helpers/db";

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

/** Two independent test users to isolate cross-user assertions. */
let userA: string;
let userB: string;

/** Two article IDs that are guaranteed not to conflict with other test modules. */
// Bare UUIDs — saved_articles.article_id is now uuid with FK to articles(id).
const ARTICLE_1 = randomUUID();
const ARTICLE_2 = randomUUID();
const ARTICLE_3 = randomUUID();

beforeAll(async () => {
  const db = getTestDb();

  // Seed users — we need valid user rows because saved_articles will FK to users.
  const r1 = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`saved-store-userA-${Date.now()}@example.com`]
  );
  const row1 = r1.rows[0];
  if (!row1) throw new Error("beforeAll: failed to seed userA");
  userA = row1.id;

  const r2 = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`saved-store-userB-${Date.now()}@example.com`]
  );
  const row2 = r2.rows[0];
  if (!row2) throw new Error("beforeAll: failed to seed userB");
  userB = row2.id;

  // Seed article rows so FK constraints on saved_articles are satisfied.
  // If articles live in a separate table; adjust the INSERT target as needed.
  // If articles are stored by opaque ID with no FK this block can be removed.
  await db.query(
    `INSERT INTO articles (id, url, title, published_at, raw_source)
     VALUES
       ($1, $2, 'Test Article 1', NOW(), 'test'),
       ($3, $4, 'Test Article 2', NOW(), 'test'),
       ($5, $6, 'Test Article 3', NOW(), 'test')
     ON CONFLICT (id) DO NOTHING`,
    [
      ARTICLE_1, `https://example.com/a/${ARTICLE_1}`,
      ARTICLE_2, `https://example.com/a/${ARTICLE_2}`,
      ARTICLE_3, `https://example.com/a/${ARTICLE_3}`,
    ]
  );
});

afterAll(async () => {
  await teardownTestDb();
});

afterEach(async () => {
  // Remove all saved rows for the test users after each test to prevent
  // state leakage between tests.
  const db = getTestDb();
  await db.query(
    "DELETE FROM saved_articles WHERE user_id = ANY($1::uuid[])",
    [[userA, userB]]
  );
});

// ---------------------------------------------------------------------------
// AC-24 — save an article
// ---------------------------------------------------------------------------

describe("AC-24 — save stores an article for a user", () => {
  it("save returns void and the article appears in the user's saved list", async () => {
    // Arrange + Act
    await save(userA, ARTICLE_1);

    // Assert — listByUser must now include the article
    const page = await listByUser(userA, { limit: 10 });
    const ids = page.items.map((item: { articleId: string }) => item.articleId);
    expect(ids).toContain(ARTICLE_1);
  });

  it("save persists a savedAt timestamp that is approximately now", async () => {
    // Arrange
    const before = Date.now();
    await save(userA, ARTICLE_1);
    const after = Date.now();

    // Act
    const page = await listByUser(userA, { limit: 10 });
    const saved = page.items.find((item: { articleId: string }) => item.articleId === ARTICLE_1);

    // Assert — savedAt must fall inside the test's own time window (±5 s tolerance)
    expect(saved).toBeDefined();
    if (!saved) throw new Error("unreachable");
    const savedAtMs = new Date(saved.savedAt).getTime();
    expect(savedAtMs).toBeGreaterThanOrEqual(before);
    expect(savedAtMs).toBeLessThanOrEqual(after + 5_000);
  });

  it("saving the same article twice throws AlreadySavedError (duplicate guard)", async () => {
    // Arrange — first save succeeds
    await save(userA, ARTICLE_1);

    // Act + Assert — second save must be rejected
    await expect(save(userA, ARTICLE_1)).rejects.toThrow(AlreadySavedError);
  });

  it("saving the same article for a different user does not throw (per-user save)", async () => {
    // Arrange — userA saves first
    await save(userA, ARTICLE_1);

    // Act + Assert — userB saving the same article is independent
    await expect(save(userB, ARTICLE_1)).resolves.not.toThrow();
  });

  it("saving multiple distinct articles for the same user all appear in saved list", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);

    // Act
    const page = await listByUser(userA, { limit: 10 });
    const ids = page.items.map((item: { articleId: string }) => item.articleId);

    // Assert
    expect(ids).toContain(ARTICLE_1);
    expect(ids).toContain(ARTICLE_2);
  });
});

// ---------------------------------------------------------------------------
// AC-30 — unsave an article
// ---------------------------------------------------------------------------

describe("AC-30 — unsave removes the article from the user's saved list", () => {
  it("unsave causes the article to no longer appear in listByUser", async () => {
    // Arrange — save first
    await save(userA, ARTICLE_1);
    const beforePage = await listByUser(userA, { limit: 10 });
    expect(beforePage.items.map((i: { articleId: string }) => i.articleId)).toContain(ARTICLE_1);

    // Act
    await unsave(userA, ARTICLE_1);

    // Assert
    const afterPage = await listByUser(userA, { limit: 10 });
    const ids = afterPage.items.map((i: { articleId: string }) => i.articleId);
    expect(ids).not.toContain(ARTICLE_1);
  });

  it("unsave reduces the count by 1", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    const countBefore = await count(userA);

    // Act
    await unsave(userA, ARTICLE_1);

    // Assert
    const countAfter = await count(userA);
    expect(countAfter).toBe(countBefore - 1);
  });

  it("unsave is idempotent — calling it a second time does not throw", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await unsave(userA, ARTICLE_1);

    // Act + Assert — second unsave on a non-existent row must not throw
    await expect(unsave(userA, ARTICLE_1)).resolves.not.toThrow();
  });

  it("unsave only affects the target user — the same article saved by another user is untouched", async () => {
    // Arrange — both users save the same article
    await save(userA, ARTICLE_1);
    await save(userB, ARTICLE_1);

    // Act — only userA unsaves
    await unsave(userA, ARTICLE_1);

    // Assert — userB's save is still present
    const pageB = await listByUser(userB, { limit: 10 });
    const idsB = pageB.items.map((i: { articleId: string }) => i.articleId);
    expect(idsB).toContain(ARTICLE_1);
  });

  it("after unsave the article can be re-saved without AlreadySavedError", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await unsave(userA, ARTICLE_1);

    // Act + Assert — re-save must succeed
    await expect(save(userA, ARTICLE_1)).resolves.not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// AC-31 — listByUser cursor pagination
// ---------------------------------------------------------------------------

describe("AC-31 — listByUser returns a cursor-paginated SavedPage", () => {
  it("returns an object with an items array and a nextCursor field", async () => {
    // Arrange
    await save(userA, ARTICLE_1);

    // Act
    const page = await listByUser(userA, { limit: 10 });

    // Assert — structural shape
    expect(Array.isArray(page.items)).toBe(true);
    expect("nextCursor" in page).toBe(true);
  });

  it("returns an empty items array and null nextCursor when the user has no saved articles", async () => {
    // Arrange — afterEach ensures no saved rows exist for userA
    // Act
    const page = await listByUser(userA, { limit: 10 });

    // Assert
    expect(page.items).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });

  it("returns empty items and null nextCursor even with limit: 1 when user has no saves", async () => {
    // Arrange — afterEach ensures no saved rows exist for userA
    // Act
    const page = await listByUser(userA, { limit: 1 });

    // Assert
    expect(page.items).toHaveLength(0);
    expect(page.nextCursor).toBeNull();
  });

  it("limits the result to the requested page size", async () => {
    // Arrange — save 3 articles, request page size 2
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await save(userA, ARTICLE_3);

    // Act
    const page = await listByUser(userA, { limit: 2 });

    // Assert — exactly 2 items returned
    expect(page.items).toHaveLength(2);
  });

  it("provides a nextCursor when there are more items beyond the current page", async () => {
    // Arrange — 3 saved, limit 2 → should yield nextCursor for the third
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await save(userA, ARTICLE_3);

    // Act
    const page = await listByUser(userA, { limit: 2 });

    // Assert
    expect(page.nextCursor).not.toBeNull();
    expect(typeof page.nextCursor).toBe("string");
  });

  it("nextCursor is null when the result set fits within a single page", async () => {
    // Arrange — 2 saved, limit 10
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);

    // Act
    const page = await listByUser(userA, { limit: 10 });

    // Assert — all items fit on one page
    expect(page.nextCursor).toBeNull();
  });

  it("using the nextCursor retrieves the subsequent page without duplicating items", async () => {
    // Arrange — 3 articles, paginate 1 at a time
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await save(userA, ARTICLE_3);

    // Act — walk cursor to exhaustion, collecting all pages
    const allPages = [];
    let currentCursor: string | null = null;
    let pageCount = 0;
    const maxIterations = 10; // safety guard to prevent infinite loops

    while (pageCount < maxIterations) {
      const page = await listByUser(userA, { cursor: currentCursor, limit: 1 });
      allPages.push(page);
      pageCount++;

      // If nextCursor is null, we've exhausted all pages
      if (page.nextCursor === null) {
        break;
      }
      currentCursor = page.nextCursor;
    }

    // Assert — exactly 3 pages, each with 1 item
    expect(allPages).toHaveLength(3);
    expect(allPages[0]!.items).toHaveLength(1);
    expect(allPages[1]!.items).toHaveLength(1);
    expect(allPages[2]!.items).toHaveLength(1);

    // Assert — no duplicates across pages
    const id1 = allPages[0]!.items[0]!.articleId;
    const id2 = allPages[1]!.items[0]!.articleId;
    const id3 = allPages[2]!.items[0]!.articleId;
    expect(id1).not.toBe(id2);
    expect(id2).not.toBe(id3);
    expect(id1).not.toBe(id3);

    // Assert — final page has nextCursor === null
    expect(allPages[2]!.nextCursor).toBeNull();
  });

  it("listByUser only returns articles saved by the requested user, not by others", async () => {
    // Arrange — userB saves articles; userA has none
    await save(userB, ARTICLE_1);
    await save(userB, ARTICLE_2);

    // Act
    const pageA = await listByUser(userA, { limit: 10 });

    // Assert
    expect(pageA.items).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// AC-35 — getSavedIds + count aggregates
// ---------------------------------------------------------------------------

describe("AC-35 — getSavedIds and count return correct aggregate data", () => {
  it("getSavedIds returns an array of all article IDs saved by the user", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);

    // Act
    const ids = await getSavedIds(userA);

    // Assert
    expect(ids).toContain(ARTICLE_1);
    expect(ids).toContain(ARTICLE_2);
    expect(ids).toHaveLength(2);
  });

  it("getSavedIds returns an empty array when the user has no saved articles", async () => {
    // Arrange — afterEach ensures clean state

    // Act
    const ids = await getSavedIds(userA);

    // Assert
    expect(ids).toEqual([]);
  });

  it("getSavedIds does not include article IDs saved by other users", async () => {
    // Arrange — userB has a save that userA does not
    await save(userB, ARTICLE_3);

    // Act
    const idsA = await getSavedIds(userA);

    // Assert
    expect(idsA).not.toContain(ARTICLE_3);
  });

  it("getSavedIds maintains per-user isolation when both users save overlapping articles", async () => {
    // Arrange — userA saves [ARTICLE_1, ARTICLE_2]; userB saves [ARTICLE_1, ARTICLE_2, ARTICLE_3]
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await save(userB, ARTICLE_1);
    await save(userB, ARTICLE_2);
    await save(userB, ARTICLE_3);

    // Act
    const idsA = await getSavedIds(userA);
    const idsB = await getSavedIds(userB);

    // Assert — userA should have exactly [ARTICLE_1, ARTICLE_2]
    expect(idsA).toHaveLength(2);
    expect(idsA).toContain(ARTICLE_1);
    expect(idsA).toContain(ARTICLE_2);
    expect(idsA).not.toContain(ARTICLE_3);

    // Assert — userB should have exactly [ARTICLE_1, ARTICLE_2, ARTICLE_3]
    expect(idsB).toHaveLength(3);
    expect(idsB).toContain(ARTICLE_1);
    expect(idsB).toContain(ARTICLE_2);
    expect(idsB).toContain(ARTICLE_3);
  });

  it("count returns 0 when the user has no saved articles", async () => {
    // Arrange — afterEach ensures clean state

    // Act
    const n = await count(userA);

    // Assert
    expect(n).toBe(0);
  });

  it("count returns the exact number of articles saved by the user", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await save(userA, ARTICLE_3);

    // Act
    const n = await count(userA);

    // Assert
    expect(n).toBe(3);
  });

  it("count reflects the correct total after a save followed by an unsave", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);
    await unsave(userA, ARTICLE_1);

    // Act
    const n = await count(userA);

    // Assert — only ARTICLE_2 remains
    expect(n).toBe(1);
  });

  it("count for userA is unaffected by userB's saves", async () => {
    // Arrange — userA saves 1; userB saves 2
    await save(userA, ARTICLE_1);
    await save(userB, ARTICLE_2);
    await save(userB, ARTICLE_3);

    // Act
    const nA = await count(userA);

    // Assert — userA count must be exactly 1
    expect(nA).toBe(1);
  });

  it("getSavedIds length matches the value returned by count for the same user", async () => {
    // Arrange
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);

    // Act
    const ids = await getSavedIds(userA);
    const n = await count(userA);

    // Assert — both aggregates agree
    expect(ids.length).toBe(n);
  });
});

// ---------------------------------------------------------------------------
// Cross-AC journey — full save → list → unsave → verify cycle
// ---------------------------------------------------------------------------

describe("AC-24 + AC-30 + AC-31 + AC-35 — full save/unsave journey", () => {
  it("completes save → list → count → unsave → re-verify cycle correctly", async () => {
    // Step 1 (AC-24): save two articles for userA
    await save(userA, ARTICLE_1);
    await save(userA, ARTICLE_2);

    // Step 2 (AC-35): count agrees
    const countAfterSave = await count(userA);
    expect(countAfterSave).toBe(2);

    // Step 3 (AC-35): getSavedIds contains both
    const ids = await getSavedIds(userA);
    expect(ids).toContain(ARTICLE_1);
    expect(ids).toContain(ARTICLE_2);

    // Step 4 (AC-31): listByUser shows both on first page (limit covers all)
    const page = await listByUser(userA, { limit: 10 });
    const pageIds = page.items.map((i: { articleId: string }) => i.articleId);
    expect(pageIds).toContain(ARTICLE_1);
    expect(pageIds).toContain(ARTICLE_2);
    expect(page.nextCursor).toBeNull();

    // Step 5 (AC-30): unsave ARTICLE_1
    await unsave(userA, ARTICLE_1);

    // Step 6: verify removal — count drops to 1
    const countAfterUnsave = await count(userA);
    expect(countAfterUnsave).toBe(1);

    // Step 7: listByUser no longer contains ARTICLE_1
    const pageAfter = await listByUser(userA, { limit: 10 });
    const pageIdsAfter = pageAfter.items.map((i: { articleId: string }) => i.articleId);
    expect(pageIdsAfter).not.toContain(ARTICLE_1);
    expect(pageIdsAfter).toContain(ARTICLE_2);
  });
});
