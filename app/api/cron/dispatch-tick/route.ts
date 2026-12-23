import { NextResponse } from "next/server";
import { tickDispatchJobs } from "@/lib/dispatch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Dispatch wave safety net. Not registered in vercel.json: Hobby only allows
 * daily crons. Call manually, from a Pro cron, or via lazy ticks in-app.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const result = await tickDispatchJobs();
  return NextResponse.json({ ok: true, ...result });
}
