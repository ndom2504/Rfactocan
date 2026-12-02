import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { nextAvailabilityUntil, refreshedUntil } from "@/lib/availability";
import { isUserOnline } from "@/lib/presence";
import { prisma } from "@/lib/prisma";

/** Heartbeat: mark current user as online; refresh Dispatch opt-in windows. */
export async function POST() {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const lastSeenAt = new Date();
  const current = await prisma.user.findUnique({
    where: { id: session.id },
    select: { courseAvailableUntil: true, colisAvailableUntil: true },
  });
  if (!current) {
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  }

  const nowMs = lastSeenAt.getTime();
  const courseAvailableUntil = refreshedUntil(
    current.courseAvailableUntil,
    nowMs
  );
  const colisAvailableUntil = refreshedUntil(
    current.colisAvailableUntil,
    nowMs
  );
  const ttl = nextAvailabilityUntil(nowMs);

  await prisma.user.update({
    where: { id: session.id },
    data: {
      lastSeenAt,
      ...(current.courseAvailableUntil != null
        ? { courseAvailableUntil: ttl }
        : {}),
      ...(current.colisAvailableUntil != null
        ? { colisAvailableUntil: ttl }
        : {}),
    },
  });

  return NextResponse.json({
    ok: true,
    lastSeenAt,
    courseAvailableUntil,
    colisAvailableUntil,
  });
}

/** Lookup another user's presence. */
export async function GET(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const userId = new URL(request.url).searchParams.get("userId");
  if (!userId) {
    return NextResponse.json({ error: "userId requis" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, lastSeenAt: true, displayName: true },
  });
  if (!user) {
    return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  }

  return NextResponse.json({
    userId: user.id,
    lastSeenAt: user.lastSeenAt,
    online: isUserOnline(user.lastSeenAt),
  });
}
