import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadStoryEngagement, syncStoryViewCount } from "@/lib/member-status-engagement";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** POST — record a unique viewer (owner views are ignored). */
export async function POST(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { id } = await params;
  try {
    const row = await prisma.memberStatus.findFirst({
      where: { id, expiresAt: { gt: new Date() } },
      select: { id: true, userId: true, viewCount: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Story introuvable" }, { status: 404 });
    }
    if (row.userId === session.id) {
      return NextResponse.json({ viewCount: row.viewCount, counted: false });
    }

    try {
      await prisma.memberStatusView.upsert({
        where: {
          statusId_viewerId: { statusId: id, viewerId: session.id },
        },
        create: { statusId: id, viewerId: session.id },
        update: { updatedAt: new Date() },
      });
      const viewCount = (await syncStoryViewCount(id)) ?? row.viewCount;
      return NextResponse.json({ viewCount, counted: true });
    } catch (tableError) {
      console.error("[member-status] view unique", tableError);
      const updated = await prisma.memberStatus.update({
        where: { id },
        data: { viewCount: { increment: 1 } },
        select: { viewCount: true },
      });
      return NextResponse.json({ viewCount: updated.viewCount, counted: true });
    }
  } catch (error) {
    console.error("[member-status] view", error);
    return NextResponse.json({ error: "Impossible d’enregistrer la vue" }, { status: 500 });
  }
}

/** GET — reaction counts for everyone; viewer list for the owner only. */
export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { id } = await params;
  const row = await prisma.memberStatus.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: { id: true, userId: true, viewCount: true },
  });
  if (!row) {
    return NextResponse.json({ error: "Story introuvable" }, { status: 404 });
  }

  const engagement = await loadStoryEngagement({
    statusId: id,
    meId: session.id,
    ownerId: row.userId,
  });
  return NextResponse.json({
    viewCount: engagement.viewers
      ? engagement.viewers.length
      : Math.max(row.viewCount, engagement.viewCount),
    myEmoji: engagement.myEmoji,
    reactions: engagement.reactions,
    viewers: engagement.viewers,
  });
}
