/**
 * GET /api/auth/verify?token=<value>
 *
 * Accepts: token query parameter
 * Returns: { sessionCookie } on success, sets Set-Cookie header
 * Errors:  400 — InvalidTokenError, TokenExpiredError, TokenAlreadyUsedError
 *          500 — unexpected failure
 */

import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { verifyMagicLink } from "@server/auth/magic-link/index";
import {
  InvalidTokenError,
  TokenExpiredError,
  TokenAlreadyUsedError,
} from "@server/auth/magic-link/errors";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const token = req.nextUrl.searchParams.get("token");

  if (!token) {
    return NextResponse.json({ error: "token query parameter is required" }, { status: 400 });
  }

  try {
    const result = await verifyMagicLink(token);
    const { sessionCookie } = result;

    const response = NextResponse.json({ ok: true });
    response.cookies.set("session", sessionCookie.value, {
      httpOnly: sessionCookie.httpOnly,
      secure: sessionCookie.secure,
      sameSite: sessionCookie.sameSite,
      maxAge: sessionCookie.maxAge,
    });

    return response;
  } catch (err: unknown) {
    if (
      err instanceof InvalidTokenError ||
      err instanceof TokenExpiredError ||
      err instanceof TokenAlreadyUsedError
    ) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
