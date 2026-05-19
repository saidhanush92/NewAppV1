import { type NextRequest, NextResponse } from "next/server";
import { runScheduledBatch } from "@server/ingestion/scheduler";

/**
 * Cron endpoint: /api/cron/ingest
 * Schedule: 0 0,6,12,18 * * * (4x daily, vercel.json)
 * Triggered by Vercel cron, verified by CRON_SECRET bearer token.
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const cronSecret = process.env.CRON_SECRET;

  // Hard-fail at startup if CRON_SECRET is not configured
  if (!cronSecret) {
    console.error("CRON_SECRET not configured");
    return NextResponse.json({ ok: false, error: "CRON_SECRET not configured" }, { status: 500 });
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runScheduledBatch("cron");
    return NextResponse.json({ ok: true, result }, { status: 200 });
  } catch (error: unknown) {
    console.error("Cron batch failed:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
