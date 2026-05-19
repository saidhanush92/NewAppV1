/**
 * Database queries for user preferences — user-prefs module.
 * Operates on users.topics, users.last_login_at, users.onboarded_at.
 */

import { getDb } from "./db";

interface UserPrefsRow {
  topics: string[] | null;
  last_login_at: Date | null;
  onboarded_at: Date | null;
}

/**
 * Fetch the prefs columns for a user.
 * Returns null if the user does not exist.
 */
export async function fetchUserPrefs(userId: string): Promise<UserPrefsRow | null> {
  const db = getDb();
  const result = await db.query<UserPrefsRow>(
    `SELECT topics, last_login_at, onboarded_at FROM users WHERE id = $1`,
    [userId]
  );
  return result.rows[0] ?? null;
}

/**
 * Update the topics array for a user.
 * topics must be non-empty — the caller is responsible for that guard.
 */
export async function updateTopics(userId: string, topics: string[]): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE users SET topics = $2::jsonb WHERE id = $1`,
    [userId, JSON.stringify(topics)]
  );
}

/**
 * Set last_login_at to NOW() for a user.
 */
export async function updateLastLogin(userId: string): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE users SET last_login_at = NOW() WHERE id = $1`,
    [userId]
  );
}

/**
 * Set onboarded_at to NOW() only if it has not already been set.
 * Idempotent: a second call preserves the original timestamp.
 */
export async function setOnboardedAt(userId: string): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE users SET onboarded_at = NOW() WHERE id = $1 AND onboarded_at IS NULL`,
    [userId]
  );
}
