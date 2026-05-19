/**
 * user-prefs public API
 *
 * Commands: setTopics, markOnboardingComplete, touchLastLogin
 * Selectors: getPrefs (exposes topics, onboardingComplete)
 * Events:    topics-updated, onboarding-completed (via subscribeToEvents)
 * Errors:    ZeroTopicsError
 *
 * State owned: users.topics, users.last_login_at, users.onboarded_at
 */

import { EventEmitter } from "node:events";
import { ZeroTopicsError } from "@shared-types/errors";
import { fetchUserPrefs, updateTopics, updateLastLogin, setOnboardedAt } from "./repo";

// ---------------------------------------------------------------------------
// Internal event bus
// ---------------------------------------------------------------------------

const bus = new EventEmitter();
// Prevent Node.js MaxListenersExceededWarning in test suites that subscribe many times
bus.setMaxListeners(50);

// ---------------------------------------------------------------------------
// Event types
// ---------------------------------------------------------------------------

type TopicsUpdatedPayload = { userId: string; topics: string[] };
type OnboardingCompletedPayload = { userId: string };

type EventMap = {
  "topics-updated": TopicsUpdatedPayload;
  "onboarding-completed": OnboardingCompletedPayload;
};

type EventName = keyof EventMap;

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/**
 * Persist a new topics selection for a user.
 * Throws ZeroTopicsError if topics is empty.
 * Emits "topics-updated" on success.
 */
export async function setTopics(userId: string, topics: string[]): Promise<void> {
  if (topics.length === 0) {
    throw new ZeroTopicsError();
  }
  await updateTopics(userId, topics);
  bus.emit("topics-updated", { userId, topics } satisfies TopicsUpdatedPayload);
}

/**
 * Mark onboarding as complete for a user.
 * Idempotent: a second call preserves the original onboarded_at timestamp.
 * Emits "onboarding-completed" on every call.
 */
export async function markOnboardingComplete(userId: string): Promise<void> {
  await setOnboardedAt(userId);
  bus.emit("onboarding-completed", { userId } satisfies OnboardingCompletedPayload);
}

/**
 * Stamp last_login_at to NOW() for a user.
 * Called by auth after magic-link verification.
 */
export async function touchLastLogin(userId: string): Promise<void> {
  await updateLastLogin(userId);
}

// ---------------------------------------------------------------------------
// Selectors
// ---------------------------------------------------------------------------

export interface UserPrefs {
  topics: string[] | null;
  onboardingComplete: boolean;
}

/**
 * Return the current prefs for a user.
 * Reads directly from Postgres — no cache.
 */
export async function getPrefs(userId: string): Promise<UserPrefs> {
  const row = await fetchUserPrefs(userId);
  if (!row) {
    return { topics: null, onboardingComplete: false };
  }
  return {
    topics: row.topics,
    onboardingComplete: row.onboarded_at !== null,
  };
}

// ---------------------------------------------------------------------------
// Event subscription
// ---------------------------------------------------------------------------

/**
 * Subscribe to a module event.
 * Returns an unsubscribe function.
 */
export function subscribeToEvents<E extends EventName>(
  event: E,
  handler: (payload: EventMap[E]) => void
): () => void {
  // EventEmitter's generic overload does not infer payload type from EventMap;
  // the cast to unknown[] is safe by construction since we control all emit calls.
  bus.on(event, handler as (...args: unknown[]) => void);
  return () => {
    bus.off(event, handler as (...args: unknown[]) => void);
  };
}
