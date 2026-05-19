/**
 * Integration tests — user-prefs module
 * Gate 7A: reference vertical slice, integration-first.
 *
 * Coverage:
 *   AC-7        — First-time user routed to /onboarding (no topics, null last_login_at)
 *   AC-9        — Selected topics persist and route to feed
 *   AC-36       — Topic changes take effect on next feed query
 *   AC-37       — Settings enforces ≥1 topic invariant (ZeroTopicsError)
 *   FR-ONB-1    — Onboarding marks onboarded_at and fires onboarding-completed event
 *
 * Mocking policy (architecture.md §4.1 + dispatch mocking guidance):
 *   - NO mock of the module under test.
 *   - NO mock of the database — tests exercise the real Postgres store via
 *     DATABASE_URL (harness CI or .env.local).
 *   - auth-session boundary is exercised through the session contract
 *     (contract://session-read) by seeding the users table directly; the
 *     session module itself is NOT called in these unit-boundary tests —
 *     user-prefs only depends on the userId string that the session layer
 *     would provide.
 *   - No timers need faking — user-prefs mutations are synchronous w.r.t.
 *     time except for onboarded_at/last_login_at, which are compared via
 *     bounded window assertions.
 *
 * Database note:
 *   Tests seed rows directly into `users` and clean up in afterEach.
 *   The module under test writes to users.topics, users.last_login_at,
 *   users.onboarded_at — verified via SELECT after each command.
 *
 * Test environment: vitest (node), no jsdom needed.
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
// Public API surface — will fail until implementation exists: RED phase.
// ---------------------------------------------------------------------------
import {
  setTopics,
  markOnboardingComplete,
  touchLastLogin,
} from "@server/prefs/index";

import { ZeroTopicsError } from "@shared-types/errors";

// ---------------------------------------------------------------------------
// DB helpers
// ---------------------------------------------------------------------------
import { getTestDb, teardownTestDb } from "../helpers/db";

// ---------------------------------------------------------------------------
// Seed helpers
// ---------------------------------------------------------------------------

/** Insert a minimal user row and return its id. */
async function seedUser(overrides?: {
  topics?: string[] | null;
  last_login_at?: Date | null;
  onboarded_at?: Date | null;
}): Promise<string> {
  const db = getTestDb();
  const email = `user-prefs-test-${randomUUID()}@example.com`;

  const topicsValue =
    overrides?.topics !== undefined
      ? JSON.stringify(overrides.topics)
      : null;

  const result = await db.query<{ id: string }>(
    `INSERT INTO users (id, email, topics, last_login_at, onboarded_at)
     VALUES (gen_random_uuid(), $1, $2::jsonb, $3, $4)
     RETURNING id`,
    [
      email,
      topicsValue,
      overrides?.last_login_at ?? null,
      overrides?.onboarded_at ?? null,
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("seed failed: no row returned");
  return row.id;
}

/** Fetch the users row for assertions. */
async function fetchUser(userId: string): Promise<{
  topics: string[] | null;
  last_login_at: Date | null;
  onboarded_at: Date | null;
}> {
  const db = getTestDb();
  const result = await db.query<{
    topics: string[] | null;
    last_login_at: Date | null;
    onboarded_at: Date | null;
  }>(
    `SELECT topics, last_login_at, onboarded_at FROM users WHERE id = $1`,
    [userId]
  );
  const row = result.rows[0];
  if (!row) throw new Error(`fetchUser: no row found for id=${userId}`);
  return row;
}

// ---------------------------------------------------------------------------
// IDs of users created in each test (for cleanup)
// ---------------------------------------------------------------------------
const createdUserIds: string[] = [];

afterEach(async () => {
  if (createdUserIds.length === 0) return;
  const db = getTestDb();
  await db.query(
    `DELETE FROM users WHERE id = ANY($1::uuid[])`,
    [createdUserIds]
  );
  createdUserIds.length = 0;
});

afterAll(async () => {
  await teardownTestDb();
});

// ---------------------------------------------------------------------------
// AC-7: First-time user is routed to onboarding after magic-link login
//
// The user-prefs module governs the *state* that the routing decision reads:
// a null topics array and null last_login_at indicate a first-time user.
// The module must not pre-populate topics or last_login_at on row creation.
// The selector prefs.onboardingComplete must return false for such a user.
// ---------------------------------------------------------------------------

describe("AC-7 — fresh user has null topics and null last_login_at (first-time routing state)", () => {
  it("a newly seeded user has null topics in the database (no default topics injected)", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);

    // Act — read the raw DB state that the onboarding-route check consults
    const row = await fetchUser(userId);

    // Assert — topics must be null, not an empty array, not a default set
    expect(row.topics).toBeNull();
  });

  it("a newly seeded user has null last_login_at (first-time indicator)", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);

    // Act
    const row = await fetchUser(userId);

    // Assert — last_login_at must be null before first touchLastLogin call
    expect(row.last_login_at).toBeNull();
  });

  it("touchLastLogin sets last_login_at to approximately now on first call", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);
    const before = new Date();

    // Act — this is what auth calls after magic-link verification
    await touchLastLogin(userId);

    const after = new Date();
    const row = await fetchUser(userId);

    // Assert — last_login_at is now set and within the call window (±5s)
    expect(row.last_login_at).not.toBeNull();
    const loginAt = row.last_login_at as Date;
    expect(loginAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 5_000);
    expect(loginAt.getTime()).toBeLessThanOrEqual(after.getTime() + 5_000);
  });

  it("user with null topics and null last_login_at has onboardingComplete = false via the selector", async () => {
    // Arrange — this user mirrors the state after magic-link click before onboarding
    const userId = await seedUser({ topics: null, last_login_at: null });
    createdUserIds.push(userId);

    // Act — the selector returns the onboarding gate status
    // Import the selector so the RED phase import fails if not yet implemented.
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);

    // Assert — must report onboarding as incomplete so the router sends to /onboarding
    expect(prefs.onboardingComplete).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// AC-9: Selected topics persist and route to feed
//
// setTopics(userId, ["tech","science"]) must:
//   1. Write ["tech","science"] to users.topics in Postgres.
//   2. Be idempotent — calling again with the same array produces the same state.
//   3. The selector prefs.topics returns the persisted array.
// ---------------------------------------------------------------------------

describe("AC-9 — setTopics persists the topics array so the feed query can filter by it", () => {
  it("setTopics writes the provided topics array to users.topics in Postgres", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);

    // Act
    await setTopics(userId, ["tech", "science"]);

    // Assert — DB row must reflect the new value
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(["tech", "science"]);
  });

  it("setTopics replaces an existing topics array when called with a new selection", async () => {
    // Arrange — user already has topics from a previous onboarding
    const userId = await seedUser({ topics: ["sports"] });
    createdUserIds.push(userId);

    // Act — user updates topics in settings
    await setTopics(userId, ["tech", "world"]);

    // Assert
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(["tech", "world"]);
  });

  it("prefs.topics selector returns the persisted array immediately after setTopics", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);

    // Act
    await setTopics(userId, ["business", "world"]);
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);

    // Assert — selector must expose the stored value
    expect(prefs.topics).toEqual(["business", "world"]);
  });

  it("setTopics with a single valid topic persists correctly (minimum valid selection)", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);

    // Act
    await setTopics(userId, ["science"]);

    // Assert
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(["science"]);
  });

  it("setTopics with all five valid topics persists all of them (maximum selection)", async () => {
    // Arrange
    const userId = await seedUser();
    createdUserIds.push(userId);
    const allTopics = ["tech", "business", "world", "science", "sports"];

    // Act
    await setTopics(userId, allTopics);

    // Assert
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(allTopics);
  });
});

// ---------------------------------------------------------------------------
// AC-36: Topic changes take effect on next feed query
//
// The persistence side of AC-36 belongs to user-prefs: setTopics must
// update users.topics so that feed-api (which reads users.topics) returns
// articles matching the new selection on its next query.
// We verify the contract at the state layer: after setTopics the DB row
// reflects the new array, and the selector returns the updated value
// without a page reload or cache invalidation step.
// ---------------------------------------------------------------------------

describe("AC-36 — topic change persisted immediately for next feed query", () => {
  it("updating topics from ['tech'] to ['tech','science'] persists the full new array", async () => {
    // Arrange — user has existing topic selection
    const userId = await seedUser({ topics: ["tech"] });
    createdUserIds.push(userId);

    // Act — user toggles science on and clicks Save changes
    await setTopics(userId, ["tech", "science"]);

    // Assert — Postgres row matches the new selection
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(["tech", "science"]);
  });

  it("prefs.topics selector reflects updated value immediately (no stale cache)", async () => {
    // Arrange
    const userId = await seedUser({ topics: ["business"] });
    createdUserIds.push(userId);

    // Act — change the topics
    await setTopics(userId, ["world", "sports"]);
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);

    // Assert — selector reads fresh value from Postgres
    expect(prefs.topics).toEqual(["world", "sports"]);
    expect(prefs.topics).not.toContain("business");
  });

  it("topics-updated event is emitted with the correct userId and topics payload", async () => {
    // Arrange — subscribe to the module's events before the mutation
    const { subscribeToEvents } = await import("@server/prefs/index");
    const received: Array<{ userId: string; topics: string[] }> = [];
    const unsubscribe = subscribeToEvents("topics-updated", (payload) => {
      received.push(payload);
    });

    const userId = await seedUser({ topics: ["tech"] });
    createdUserIds.push(userId);

    // Act
    await setTopics(userId, ["tech", "world"]);

    // Assert — exactly one event with correct payload
    unsubscribe();
    expect(received).toHaveLength(1);
    const event = received[0];
    if (!event) throw new Error("unreachable");
    expect(event.userId).toBe(userId);
    expect(event.topics).toEqual(["tech", "world"]);
  });
});

// ---------------------------------------------------------------------------
// AC-37: Settings enforces ≥1 topic invariant
//
// setTopics(userId, []) must throw ZeroTopicsError.
// The DB row must remain unchanged after the error.
// ---------------------------------------------------------------------------

describe("AC-37 — setTopics rejects an empty topics array with ZeroTopicsError", () => {
  it("setTopics([]) throws ZeroTopicsError", async () => {
    // Arrange
    const userId = await seedUser({ topics: ["tech"] });
    createdUserIds.push(userId);

    // Act + Assert
    await expect(setTopics(userId, [])).rejects.toThrow(ZeroTopicsError);
  });

  it("the topics array in Postgres is unchanged after a ZeroTopicsError", async () => {
    // Arrange — user has a valid prior selection
    const userId = await seedUser({ topics: ["sports"] });
    createdUserIds.push(userId);

    // Act — attempt invalid deselect
    await expect(setTopics(userId, [])).rejects.toThrow(ZeroTopicsError);

    // Assert — prior selection is preserved (no partial write)
    const row = await fetchUser(userId);
    expect(row.topics).toEqual(["sports"]);
  });

  it("ZeroTopicsError has error code ZERO_TOPICS", async () => {
    // Arrange
    const userId = await seedUser({ topics: ["world"] });
    createdUserIds.push(userId);

    // Act
    let caughtError: unknown;
    try {
      await setTopics(userId, []);
    } catch (err) {
      caughtError = err;
    }

    // Assert — the thrown error is the correct subclass with the expected code
    expect(caughtError).toBeInstanceOf(ZeroTopicsError);
    expect((caughtError as ZeroTopicsError).code).toBe("ZERO_TOPICS");
  });
});

// ---------------------------------------------------------------------------
// FR-ONB-1: Onboarding marks onboarded_at and fires onboarding-completed event
//
// The PRD ties FR-ONB-1 to Capability C-2 (onboarding topic selection).
// The user-prefs module owns: users.onboarded_at (state_owned) and the
// onboarding-completed event (public_api.events). markOnboardingComplete
// must set onboarded_at and emit the event.
// ---------------------------------------------------------------------------

describe("FR-ONB-1 — markOnboardingComplete persists onboarded_at and emits onboarding-completed event", () => {
  it("markOnboardingComplete sets users.onboarded_at to approximately now", async () => {
    // Arrange — user has selected topics but not yet completed onboarding
    const userId = await seedUser({ topics: ["tech"], onboarded_at: null });
    createdUserIds.push(userId);
    const before = new Date();

    // Act
    await markOnboardingComplete(userId);

    const after = new Date();
    const row = await fetchUser(userId);

    // Assert — onboarded_at is now set within the call window
    expect(row.onboarded_at).not.toBeNull();
    const onboardedAt = row.onboarded_at as Date;
    expect(onboardedAt.getTime()).toBeGreaterThanOrEqual(before.getTime() - 5_000);
    expect(onboardedAt.getTime()).toBeLessThanOrEqual(after.getTime() + 5_000);
  });

  it("prefs.onboardingComplete selector returns true after markOnboardingComplete", async () => {
    // Arrange
    const userId = await seedUser({ topics: ["science"], onboarded_at: null });
    createdUserIds.push(userId);

    // Act
    await markOnboardingComplete(userId);
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);

    // Assert — selector must reflect the completed state
    expect(prefs.onboardingComplete).toBe(true);
  });

  it("onboarding-completed event is emitted with the correct userId", async () => {
    // Arrange
    const { subscribeToEvents } = await import("@server/prefs/index");
    const received: Array<{ userId: string }> = [];
    const unsubscribe = subscribeToEvents("onboarding-completed", (payload) => {
      received.push(payload);
    });

    const userId = await seedUser({ topics: ["world"], onboarded_at: null });
    createdUserIds.push(userId);

    // Act
    await markOnboardingComplete(userId);

    // Assert
    unsubscribe();
    expect(received).toHaveLength(1);
    const event = received[0];
    if (!event) throw new Error("unreachable");
    expect(event.userId).toBe(userId);
  });

  it("markOnboardingComplete is idempotent — calling it twice does not reset onboarded_at", async () => {
    // Arrange
    const userId = await seedUser({ topics: ["tech"], onboarded_at: null });
    createdUserIds.push(userId);

    // Act — first call
    await markOnboardingComplete(userId);
    const rowAfterFirst = await fetchUser(userId);
    const firstOnboardedAt = rowAfterFirst.onboarded_at as Date;

    // Act — second call (idempotent / re-trigger guard)
    await markOnboardingComplete(userId);
    const rowAfterSecond = await fetchUser(userId);
    const secondOnboardedAt = rowAfterSecond.onboarded_at as Date;

    // Assert — onboarded_at is set and the timestamp from the first call is preserved
    expect(secondOnboardedAt.getTime()).toBe(firstOnboardedAt.getTime());
  });

  it("user with non-null onboarded_at reports onboardingComplete = true via selector", async () => {
    // Arrange — seed a user who was already onboarded in a prior session
    const pastDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const userId = await seedUser({ topics: ["sports"], onboarded_at: pastDate });
    createdUserIds.push(userId);

    // Act
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);

    // Assert
    expect(prefs.onboardingComplete).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Full vertical slice — onboarding journey through user-prefs
//
// Models the G7A reference slice: new user → magic-link → touch login →
// set topics → mark onboarding complete → verify final state.
// ---------------------------------------------------------------------------

describe("user-prefs vertical slice — onboarding journey from first login to completion", () => {
  it("completes the new-user onboarding flow: touchLastLogin → setTopics → markOnboardingComplete", async () => {
    // Step 1: new user arrives after magic-link click (null topics, null last_login_at)
    const userId = await seedUser();
    createdUserIds.push(userId);

    const initialRow = await fetchUser(userId);
    expect(initialRow.topics).toBeNull();
    expect(initialRow.last_login_at).toBeNull();
    expect(initialRow.onboarded_at).toBeNull();

    // Step 2: auth module calls touchLastLogin to stamp the first visit
    await touchLastLogin(userId);
    const afterLogin = await fetchUser(userId);
    expect(afterLogin.last_login_at).not.toBeNull();

    // Step 3: user selects topics on /onboarding and clicks Continue (AC-9)
    await setTopics(userId, ["tech", "science"]);
    const afterTopics = await fetchUser(userId);
    expect(afterTopics.topics).toEqual(["tech", "science"]);

    // Step 4: user swipes first card; onboarding-completed fires (FR-ONB-1)
    await markOnboardingComplete(userId);

    // Step 5: verify final state — onboarded_at set, topics retained
    const { getPrefs } = await import("@server/prefs/index");
    const finalPrefs = await getPrefs(userId);

    expect(finalPrefs.onboardingComplete).toBe(true);
    expect(finalPrefs.topics).toEqual(["tech", "science"]);
  });

  it("returning user can update topics — change persists immediately (AC-36 slice)", async () => {
    // Arrange — returning user who has already onboarded
    const pastDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const userId = await seedUser({
      topics: ["tech"],
      last_login_at: pastDate,
      onboarded_at: pastDate,
    });
    createdUserIds.push(userId);

    // Act — user opens /settings and changes topics
    await setTopics(userId, ["tech", "world", "science"]);

    // Assert — new topics are immediately visible to the feed-api
    const { getPrefs } = await import("@server/prefs/index");
    const prefs = await getPrefs(userId);
    expect(prefs.topics).toEqual(["tech", "world", "science"]);
    expect(prefs.onboardingComplete).toBe(true);
  });
});
