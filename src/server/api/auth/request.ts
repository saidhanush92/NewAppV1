/**
 * POST /api/auth/request
 *
 * Accepts: { email: string }
 * Returns: { sent: true } on success
 * Errors:  400 — EmailNotAllowlistedError
 *          429 — RateLimitedError
 *          500 — unexpected failure
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { requestMagicLink } from "@server/auth/magic-link/index";
import { EmailNotAllowlistedError, RateLimitedError } from "@server/auth/magic-link/errors";

export async function POST(req: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    typeof body !== "object" ||
    body === null ||
    typeof (body as Record<string, unknown>)["email"] !== "string"
  ) {
    return NextResponse.json({ error: "email field is required" }, { status: 400 });
  }

  const email = (body as Record<string, string>)["email"]!;

  try {
    const result = await requestMagicLink(email);
    return NextResponse.json(result);
  } catch (err: unknown) {
    if (err instanceof EmailNotAllowlistedError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof RateLimitedError) {
      return NextResponse.json(
        { error: err.message, retryAfterMs: err.retryAfterMs },
        { status: 429 }
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
