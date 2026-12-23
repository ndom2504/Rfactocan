import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { tickDispatchJobs } from "@/lib/dispatch";
import { prisma } from "@/lib/prisma";
import { scheduleBackground } from "@/lib/schedule";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const now = new Date();
  scheduleBackground(tickDispatchJobs());
  const rows = await prisma.dispatchOffer.findMany({
    where: {
      userId: session.id,
      status: "OFFERED",
      expiresAt: { gt: now },
      job: { status: "OPEN" },
    },
    include: {
      job: {
        select: {
          id: true,
          kind: true,
          listingType: true,
          listingId: true,
          exclusive: true,
          wave: true,
          radiusKm: true,
          waveExpiresAt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    offers: rows.map((row) => ({
      id: row.id,
      wave: row.wave,
      expiresAt: row.expiresAt,
      job: {
        ...row.job,
        href:
          row.job.listingType === "trip"
            ? `/trips/${row.job.listingId}`
            : `/requests/${row.job.listingId}`,
      },
    })),
  });
}
