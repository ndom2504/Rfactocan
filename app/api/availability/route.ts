import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import {
  serializeAvailability,
  untilAfterToggle,
} from "@/lib/availability";
import { tickDispatchJobs } from "@/lib/dispatch";
import { prisma } from "@/lib/prisma";
import { scheduleBackground } from "@/lib/schedule";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    course: z.boolean().optional(),
    colis: z.boolean().optional(),
  })
  .refine((b) => b.course !== undefined || b.colis !== undefined, {
    message: "course ou colis requis",
  });

async function loadMe(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      courseAvailableUntil: true,
      colisAvailableUntil: true,
      lastSeenAt: true,
      lastLat: true,
      lastLng: true,
      lastLocationAt: true,
    },
  });
}

export async function GET() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const user = await loadMe(session.id);
  if (!user) {
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  }
  scheduleBackground(tickDispatchJobs());
  return NextResponse.json({ availability: serializeAvailability(user) });
}

export async function POST(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }

  const data: {
    courseAvailableUntil?: Date | null;
    colisAvailableUntil?: Date | null;
  } = {};
  if (parsed.data.course !== undefined) {
    data.courseAvailableUntil = untilAfterToggle(parsed.data.course);
  }
  if (parsed.data.colis !== undefined) {
    data.colisAvailableUntil = untilAfterToggle(parsed.data.colis);
  }

  scheduleBackground(tickDispatchJobs());
  const user = await prisma.user.update({
    where: { id: session.id },
    data,
    select: {
      courseAvailableUntil: true,
      colisAvailableUntil: true,
      lastSeenAt: true,
      lastLat: true,
      lastLng: true,
      lastLocationAt: true,
    },
  });

  return NextResponse.json({ availability: serializeAvailability(user) });
}
