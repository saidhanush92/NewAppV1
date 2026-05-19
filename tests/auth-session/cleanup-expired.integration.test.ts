/**
 * Integration test — cleanupExpiredSessions
 *
 * Verifies that the scheduled cleanup deletes only sessions whose expires_at
 * is in the past, leaving still-valid sessions intact.
 *
 * Mocking policy: NO mocks — exercises the real Postgres session store via
 * the same DATABASE_URL the module under test uses.
 */

import { describe, it, expect, beforeAll, afterAll, afterEach } from "vitest";
import { randomUUID } from "node:crypto";

import { cleanupExpiredSessions } from "@server/auth/session/index";
import { getTestDb, teardownTestDb } from "../helpers/db";

let testUserId: string;

beforeAll(async () => {
  const db = getTestDb();
  const result = await db.query<{ id: string }>(
    `INSERT INTO users (id, email)
     VALUES (gen_random_uuid(), $1)
     RETURNING id`,
    [`cleanup-test-${Date.now()}@example.com`]
  );
  const row = result.rows[0];
  if (!row) throw new Error("expected user row");
  testUserId = row.id;
});

afterEach(async () => {
  const db = getTestDb();
  await db.query("DELETE FROM sessions WHERE user_id = $1", [testUserId]);
});

afterAll(async () => {
  await teardownTestDb();
});

describe("cleanupExpiredSessions", () => {
  it("deletes only expired sessions, leaving valid sessions intact", async () => {
    // Arrange — 2 expired + 1 valid session
    const db = getTestDb();
    const expiredA = randomUUID();
    const expiredB = randomUUID();
    const validId = randomUUID();
    const validToken = randomUUID();

    await db.query(
      `INSERT INTO sessions (id, user_id, token, expires_at)
       VALUES ($1, $2, $3, NOW() - interval '1 hour'),
              ($4, $2, $5, NOW() - interval '2 days'),
              ($6, $2, $7, NOW() + interval '1 hour')`,
      [
        expiredA,
        testUserId,
        randomUUID(),
        expiredB,
        randomUUID(),
        validId,
        validToken,
      ]
    );

    // Act
    const { deletedCount } = await cleanupExpiredSessions();

    // Assert — exactly 2 expired rows deleted
    expect(deletedCount).toBe(2);

    // Only the valid session remains for this user
    const remaining = await db.query<{ id: string }>(
      "SELECT id FROM sessions WHERE user_id = $1",
      [testUserId]
    );
    expect(remaining.rowCount).toBe(1);
    expect(remaining.rows[0]?.id).toBe(validId);
  });

  it("returns deletedCount of 0 when there are no expired sessions", async () => {
    const { deletedCount } = await cleanupExpiredSessions();
    expect(deletedCount).toBe(0);
  });
});
