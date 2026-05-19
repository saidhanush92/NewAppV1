/**
 * Test-only auth bypass route.
 *
 * SECURITY: returns 404 unless E2E_TEST_BYPASS === "true" AND NODE_ENV !== "production".
 * Used by Playwright to skip the magic-link round-trip when seeding an authed session.
 *
 * POST /api/test/login { email: string } -> { ok: true, userId: string }
 * Sets the `session` cookie with the same shape as createSession().
 */

import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@server/auth/session/db";
import { createSession } from "@server/auth/session/index";

function bypassEnabled(): boolean {
  return (
    process.env.E2E_TEST_BYPASS === "true" &&
    process.env.NODE_ENV !== "production"
  );
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  if (!bypassEnabled()) {
    return new NextResponse("Not found", { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const email =
    typeof body === "object" && body !== null && "email" in body
      ? String((body as { email: unknown }).email ?? "").trim().toLowerCase()
      : "";

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "valid email required" }, { status: 400 });
  }

  const db = getDb();

  // Upsert user
  const upsert = await db.query<{ id: string }>(
    `INSERT INTO users (email)
     VALUES ($1)
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
     RETURNING id`,
    [email]
  );
  const userId = upsert.rows[0]?.id;
  if (!userId) {
    return NextResponse.json({ error: "failed to upsert user" }, { status: 500 });
  }

  const sessionCookie = await createSession(userId);

  const res = NextResponse.json({ ok: true, userId });
  res.cookies.set("session", sessionCookie.value, {
    httpOnly: sessionCookie.httpOnly,
    // E2E runs over http://localhost:3000 — secure cookies are not sent over http.
    // Override to false in dev/test so the browser actually stores the cookie.
    secure: false,
    sameSite: sessionCookie.sameSite,
    maxAge: sessionCookie.maxAge,
    path: "/",
  });
  return res;
}

export async function GET(): Promise<NextResponse> {
  if (!bypassEnabled()) {
    return new NextResponse("Not found", { status: 404 });
  }
  return NextResponse.json({ ok: true, hint: "POST { email } to log in" });
}
