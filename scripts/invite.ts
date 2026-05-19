/**
 * Admin invite script — creates a user row and returns a magic-link URL.
 * Usage: DATABASE_URL=... pnpm tsx scripts/invite.ts <email>
 */

/* eslint-disable no-console */
// CLI script — stdout is the user interface

import { Pool } from "pg";

async function main(): Promise<void> {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: pnpm tsx scripts/invite.ts <email>");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  const pool = new Pool({ connectionString, max: 1 });

  try {
    const result = await pool.query<{ id: string }>(
      `INSERT INTO users (id, email)
       VALUES (gen_random_uuid(), $1)
       ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
       RETURNING id`,
      [email]
    );

    const userId = result.rows[0]?.id;
    if (!userId) throw new Error("Failed to upsert user.");

    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    const magicLinkUrl = `${appUrl}/auth/request?email=${encodeURIComponent(email)}`;

    console.log(`User created: ${userId}`);
    console.log(`Magic link URL: ${magicLinkUrl}`);
  } finally {
    await pool.end();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
