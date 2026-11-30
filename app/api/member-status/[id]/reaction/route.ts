import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { canonicalDmReaction } from "@/lib/dm-reactions";
import { loadStoryEngagement } from "@/lib/member-status-engagement";
import { notifyUserBackground } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const putSchema = z.object({
  emoji: z.string().min(1).max(16).nullable(),
});

export async function PUT(request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const row = await prisma.memberStatus.findFirst({
      where: { id, expiresAt: { gt: new Date() } },
      select: { id: true, userId: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Story introuvable" }, { status: 404 });
    }
    if (row.userId === session.id) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas réagir à votre propre story." },
        { status: 400 }
      );
    }

    const parsed = putSchema.parse(await request.json());
    const emoji = canonicalDmReaction(parsed.emoji);
    if (parsed.emoji && !emoji) {
      return NextResponse.json({ error: "Réaction invalide." }, { status: 400 });
    }

    const existing = await prisma.memberStatusReaction.findUnique({
      where: { statusId_userId: { statusId: id, userId: session.id } },
    });

    let nextEmoji: string | null = null;
    if (!emoji || existing?.emoji === emoji) {
      if (existing) {
        await prisma.memberStatusReaction.delete({ where: { id: existing.id } });
      }
    } else if (existing) {
      await prisma.memberStatusReaction.update({
        where: { id: existing.id },
        data: { emoji },
      });
      nextEmoji = emoji;
    } else {
      await prisma.memberStatusReaction.create({
        data: { statusId: id, userId: session.id, emoji },
      });
      nextEmoji = emoji;
    }

    try {
      await prisma.memberStatusView.upsert({
        where: {
          statusId_viewerId: { statusId: id, viewerId: session.id },
        },
        create: { statusId: id, viewerId: session.id },
        update: { updatedAt: new Date() },
      });
    } catch {
      /* viewer table optional */
    }

    if (nextEmoji && nextEmoji !== existing?.emoji) {
      notifyUserBackground({
        userId: row.userId,
        type: "story_reaction",
        title: "Réaction à votre story",
        body: `${session.displayName || "Un membre"} a réagi ${nextEmoji} à votre story`,
        href: "/messages",
        data: { storyId: id, authorId: row.userId },
      });
    }

    const engagement = await loadStoryEngagement({
      statusId: id,
      meId: session.id,
      ownerId: row.userId,
    });
    return NextResponse.json({
      myEmoji: engagement.myEmoji,
      reactions: engagement.reactions,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Réaction invalide." },
        { status: 400 }
      );
    }
    console.error("[member-status] reaction", error);
    return NextResponse.json(
      {
        error:
          "Impossible d’enregistrer la réaction. Exécutez prisma/neon-member-status-engagement.sql.",
      },
      { status: 500 }
    );
  }
}
