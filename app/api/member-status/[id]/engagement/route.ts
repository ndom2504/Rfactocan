import { NextResponse } from "next/server";
import { GET as getViewers } from "@/app/api/member-status/[id]/view/route";

export const runtime = "nodejs";

/** Alias of GET /view — owner viewers + reaction counts. */
export async function GET(
  request: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  return getViewers(request, ctx);
}
