import { NextResponse } from "next/server";
import { tickDispatchJobs } from "@/lib/dispatch";
import { releaseExpiredPayments } from "@/lib/payments/expiry";

export const runtime = "nodejs";

/**
 * Daily cron (Hobby plan): expire unpaid AWAITING_PAYMENT bookings past 24h.
 * Lazy expiry on GET booking / POST checkout still covers most cases.
 * Protect with Authorization: Bearer $CRON_SECRET (Vercel Cron).
 *
 * Future: same pattern for RINGING calls → MISSED (45s) at
 * /api/cron/expire-calls calling markMissedRingingCalls() from lib/calls.ts.
 * Lazy expiry on GET/POST /api/calls already covers the control plane.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const expired = await releaseExpiredPayments();
  const dispatch = await tickDispatchJobs();
  return NextResponse.json({ ok: true, expired, dispatch });
}
