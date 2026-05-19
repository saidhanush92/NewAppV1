/**
 * Integration tests — dismissed-store module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-25               — Users can dismiss articles from feed; dismissed articles
 *                         do not reappear.
 *   AC-FEED-DISMISS-UNDO — Dismissed articles can be un-dismissed within a 5-second
 *                          grace period; undo is rejected after the grace period
 *                          expires.
 *
 * Mocking policy (dispatch mocking guidance):
 *   - NO mock of the module under test.
 *   - NO mock of the database — tests exercise the real Postgres dismissed store.
 *   - For grace-period tests, pass gracePeriodSec explicitly to
 *     undoDismissWithinGrace so tests do not depend on wall-clock time.
 *   - DATABASE_URL must be set in the test environment (.env.local or CI).
 *
 * Test environment: vitest (node), no jsdom needed.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { randomUUID } from "node:crypto";

// Public API surface — imported from the module's public index.
// These imports will fail until implementation exists: RED phase.
import {
  dismiss,
  undoDismissWithinGrace,
  getDismissedIds,
} from "@server/stores/dismissed/index";

import {
  AlreadyDismissedError,
  GraceExpiredError,
  NeverDismissedError,
} from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB helpers — connect to the real Postgres used by the harness.
// ---------------------------------------------------------------------------
import { getTestDb, teardownTestDb, seedArticle } from "../helpers/db";

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

/** A seeded user id reused across tests. */
let testUserId: string;

/** A second seeded user id used for isolation tests. */
let otherUserId: string;

beforeAll(async () => {
  const db = getTestDb();

  const result = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`dismissed-test-${Date.now()}@example.com`]
  );
  const row = result.rows[0];
  if (!row) throw new Error("expected row for testUserId");
  testUserId = row.id;

  const result2 = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`dismissed-other-${Date.now()}@example.com`]
  );
  const row2 = result2.rows[0];
  if (!row2) throw new Error("expected row for otherUserId");
  otherUserId = row2.id;
});

afterAll(async () => {
  await teardownTestDb();
});

afterEach(async () => {
  // Remove all dismissed rows for both test users to prevent state leakage.
  const db = getTestDb();
  await db.query(
    "DELETE FROM dismissed_articles WHERE user_id = $1 OR user_id = $2",
    [testUserId, otherUserId]
  );
});

// ---------------------------------------------------------------------------
// AC-25: Users can dismiss articles; dismissed articles do not reappear
// ---------------------------------------------------------------------------

describe("AC-25 — dismiss records the dismissal for the user", () => {
  it("getDismissedIds returns the articleId after dismiss is called", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act
    await dismiss(testUserId, articleId);
    const dismissed = await getDismissedIds(testUserId);

    // Assert
    expect(dismissed).toContain(articleId);
  });

  it("getDismissedIds returns an empty array when the user has dismissed nothing", async () => {
    // Arrange — afterEach ensures a clean slate

    // Act
    const dismissed = await getDismissedIds(testUserId);

    // Assert
    expect(dismissed).toHaveLength(0);
  });

  it("getDismissedIds returns all dismissed articleIds when multiple articles are dismissed", async () => {
    // Arrange
    const articleA = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    const articleB = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    const articleC = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act
    await dismiss(testUserId, articleA);
    await dismiss(testUserId, articleB);
    await dismiss(testUserId, articleC);
    const dismissed = await getDismissedIds(testUserId);

    // Assert
    expect(dismissed).toContain(articleA);
    expect(dismissed).toContain(articleB);
    expect(dismissed).toContain(articleC);
  });

  it("dismissed articles for one user do not appear in another user's dismissed list", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act
    await dismiss(testUserId, articleId);
    const otherDismissed = await getDismissedIds(otherUserId);

    // Assert — otherUserId has no overlap with testUserId's dismissals
    expect(otherDismissed).not.toContain(articleId);
  });

  it("dismiss throws AlreadyDismissedError when the same article is dismissed twice", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);

    // Act + Assert — second dismiss for the same user+article is rejected
    await expect(dismiss(testUserId, articleId)).rejects.toThrow(
      AlreadyDismissedError
    );
  });

  it("dismissing the same article for two different users does not throw (per-user scope)", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act — both users independently dismiss the same article
    await dismiss(testUserId, articleId);
    await expect(dismiss(otherUserId, articleId)).resolves.not.toThrow();

    // Assert — both users now have the article in their dismissed list
    const dismissed1 = await getDismissedIds(testUserId);
    const dismissed2 = await getDismissedIds(otherUserId);
    expect(dismissed1).toContain(articleId);
    expect(dismissed2).toContain(articleId);
  });

  it("getDismissedIds does not include articleIds that were dismissed by other users only", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(otherUserId, articleId);

    // Act
    const dismissed = await getDismissedIds(testUserId);

    // Assert — testUserId sees an empty list; the other user's dismissal is invisible
    expect(dismissed).not.toContain(articleId);
  });

  it("dismiss with non-existent userId throws ForeignKeyViolationError", async () => {
    // Arrange — use a UUID that does not correspond to any user
    const nonExistentUserId = randomUUID();
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act + Assert — attempt to dismiss with a userId that doesn't exist
    // should raise a foreign key constraint error
    await expect(dismiss(nonExistentUserId, articleId)).rejects.toThrow();
  });

  it("getDismissedIds with non-existent userId returns empty array", async () => {
    // Arrange — use a UUID that does not correspond to any user
    const nonExistentUserId = randomUUID();

    // Act
    const dismissed = await getDismissedIds(nonExistentUserId);

    // Assert — graceful empty result; no throw, just an empty list
    expect(dismissed).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// AC-FEED-DISMISS-UNDO: grace-period undo — within 5 s and after 5 s
// ---------------------------------------------------------------------------

describe("AC-FEED-DISMISS-UNDO — undoDismissWithinGrace removes dismissal when called within grace period", () => {
  it("undoDismissWithinGrace removes the article from the dismissed list when called within grace period", async () => {
    // Arrange — dismiss an article; immediately undo within a 5-second grace window
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);

    // Act — call undo 0 seconds after dismiss (well within 5-second grace)
    await undoDismissWithinGrace(testUserId, articleId, 5);

    // Assert — article is no longer in the dismissed list
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).not.toContain(articleId);
  });

  it("getDismissedIds returns an empty array after a single dismiss is undone within grace", async () => {
    // Arrange
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);

    // Act
    await undoDismissWithinGrace(testUserId, articleId, 5);

    // Assert
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toHaveLength(0);
  });

  it("undoDismissWithinGrace with gracePeriodSec=0 rejects immediately (boundary: 0s grace is already expired)", async () => {
    // Arrange — dismiss, then attempt undo with a zero-second grace (already expired)
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);

    // Act + Assert — 0-second grace means any elapsed time exceeds the window
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 0)
    ).rejects.toThrow(GraceExpiredError);

    // Assert — article remains in the dismissed list after the failed undo
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toContain(articleId);
  });

  it("undoDismissWithinGrace rejects after gracePeriodSec has elapsed (DB-seeded dismissal timestamp in the past)", async () => {
    // Arrange — seed a dismissed_articles row with dismissed_at = 10 seconds ago,
    // simulating a dismiss that occurred before the 5-second grace window closed.
    const db = getTestDb();
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    await db.query(
      `INSERT INTO dismissed_articles (user_id, article_id, dismissed_at)
       VALUES ($1, $2, NOW() - interval '10 seconds')`,
      [testUserId, articleId]
    );

    // Act + Assert — undo with 5-second grace must be rejected because the
    // dismiss happened 10 s ago (10 > 5), exceeding the grace window.
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 5)
    ).rejects.toThrow(GraceExpiredError);

    // Assert — article remains dismissed after the failed undo attempt
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toContain(articleId);
  });

  it("undoDismissWithinGrace succeeds when dismissed_at is exactly at the grace boundary (DB-seeded: dismissed_at = now - 4 seconds, grace = 5)", async () => {
    // Arrange — seed a dismissal that occurred 4 seconds ago; grace window is 5 s.
    const db = getTestDb();
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    await db.query(
      `INSERT INTO dismissed_articles (user_id, article_id, dismissed_at)
       VALUES ($1, $2, NOW() - interval '4 seconds')`,
      [testUserId, articleId]
    );

    // Act — 4 s elapsed < 5 s grace; undo should succeed
    await undoDismissWithinGrace(testUserId, articleId, 5);

    // Assert — article is no longer dismissed
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).not.toContain(articleId);
  });

  it("undoDismissWithinGrace rejects when dismissed_at is at 5 seconds ago and grace is exactly 5 (boundary: expired at the limit)", async () => {
    // Arrange — seed a dismissal that occurred exactly 5 seconds ago; grace = 5 s.
    const db = getTestDb();
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    await db.query(
      `INSERT INTO dismissed_articles (user_id, article_id, dismissed_at)
       VALUES ($1, $2, NOW() - interval '5 seconds')`,
      [testUserId, articleId]
    );

    // Act + Assert — elapsed == grace; the window is closed (strict less-than)
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 5)
    ).rejects.toThrow(GraceExpiredError);

    // Assert — article remains dismissed
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toContain(articleId);
  });

  it("undoDismissWithinGrace rejects when called for an article that was never dismissed", async () => {
    // Arrange — no dismiss has been called for this article
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    // Act + Assert — attempting to undo a non-existent dismissal must throw
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 5)
    ).rejects.toThrow(NeverDismissedError);
  });

  it("undoDismissWithinGrace for userA does not affect the dismissal of the same article for userB", async () => {
    // Arrange — both users dismiss the same article
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);
    await dismiss(otherUserId, articleId);

    // Act — only testUserId undoes within grace
    await undoDismissWithinGrace(testUserId, articleId, 5);

    // Assert — testUserId's dismissal is removed
    const dismissedA = await getDismissedIds(testUserId);
    expect(dismissedA).not.toContain(articleId);

    // Assert — otherUserId's dismissal is unaffected
    const dismissedB = await getDismissedIds(otherUserId);
    expect(dismissedB).toContain(articleId);
  });

  it("double-undo (undo after successful undo) throws NeverDismissedError", async () => {
    // Arrange — dismiss an article, then undo it successfully within grace
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);
    await undoDismissWithinGrace(testUserId, articleId, 5);

    // Verify the article is no longer in the dismissed list
    const dismissed = await getDismissedIds(testUserId);
    expect(dismissed).not.toContain(articleId);

    // Act + Assert — attempt to undo again; the article is no longer in the dismissed table
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 5)
    ).rejects.toThrow(NeverDismissedError);
  });
});

// ---------------------------------------------------------------------------
// AC-25 + AC-FEED-DISMISS-UNDO — full dismiss/undo vertical slice
// ---------------------------------------------------------------------------

describe("AC-25 + AC-FEED-DISMISS-UNDO — full dismiss → undo → re-dismiss cycle", () => {
  it("completes dismiss → undo within grace → re-dismiss cycle without error", async () => {
    // Step 1: user dismisses article (AC-25)
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });
    await dismiss(testUserId, articleId);

    let dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toContain(articleId);

    // Step 2: user undoes dismissal within 5-second grace (AC-FEED-DISMISS-UNDO)
    await undoDismissWithinGrace(testUserId, articleId, 5);

    dismissed = await getDismissedIds(testUserId);
    expect(dismissed).not.toContain(articleId);

    // Step 3: article reappears in feed (not in dismissed list); user can dismiss again (AC-25)
    await dismiss(testUserId, articleId);

    dismissed = await getDismissedIds(testUserId);
    expect(dismissed).toContain(articleId);
  });

  it("article dismissed beyond grace window remains dismissed and cannot be undone", async () => {
    // Arrange — seed a stale dismissal (10 seconds ago)
    const db = getTestDb();
    const articleId = await seedArticle({ id: randomUUID(), topic: "dismissed-test-topic" });

    await db.query(
      `INSERT INTO dismissed_articles (user_id, article_id, dismissed_at)
       VALUES ($1, $2, NOW() - interval '10 seconds')`,
      [testUserId, articleId]
    );

    // Assert — article is in the dismissed list
    const before = await getDismissedIds(testUserId);
    expect(before).toContain(articleId);

    // Act — attempt undo after grace window has closed
    await expect(
      undoDismissWithinGrace(testUserId, articleId, 5)
    ).rejects.toThrow(GraceExpiredError);

    // Assert — article is still dismissed (the undo was rejected)
    const after = await getDismissedIds(testUserId);
    expect(after).toContain(articleId);
  });
});
