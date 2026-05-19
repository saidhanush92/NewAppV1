/**
 * Database pool singleton for auth-session module.
 * Reads DATABASE_URL from environment — never hardcoded.
 */

import { Pool } from "pg";

let pool: Pool | null = null;

export function getDb(): Pool {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "[auth-session] DATABASE_URL environment variable is not set."
    );
  }

  pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });

  return pool;
}
