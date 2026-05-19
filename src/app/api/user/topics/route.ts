/**
 * POST /api/user/topics
 * Updates the authenticated user's topic preferences.
 * Contract consumer: src/features/settings/actions/updateTopics.ts
 */

import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { readSession } from "@server/auth/session/index";
import { setTopics } from "@server/prefs";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get("session")?.value ?? "";

  let session = null;
  try {
    session = await readSession(cookieValue);
  } catch {
    // expired
  }
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const topics =
    typeof body === "object" && body !== null && "topics" in body
      ? (body as { topics: unknown }).topics
      : null;

  if (!Array.isArray(topics) || !topics.every((t) => typeof t === "string")) {
    return NextResponse.json({ error: "topics must be string[]" }, { status: 400 });
  }

  try {
    await setTopics(session.user.id, topics as string[]);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
