import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { messageNotificationText } from "@/lib/chat-reply";
import {
  assertDirectContactAllowed,
  conversationPath,
  getOrCreateDirectThread,
} from "@/lib/dm";
import { encodeStoryReply } from "@/lib/member-status-engagement";
import { isAllowedMediaUrl } from "@/lib/member-status";
import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const postSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const parsed = postSchema.parse(await request.json());
    const row = await prisma.memberStatus.findFirst({
      where: { id, expiresAt: { gt: new Date() } },
      select: { id: true, userId: true, caption: true, mediaUrl: true },
    });
    if (!row) {
      return NextResponse.json({ error: "Story introuvable" }, { status: 404 });
    }
    if (row.userId === session.id) {
      return NextResponse.json(
        { error: "Vous ne pouvez pas répondre à votre propre story." },
        { status: 400 }
      );
    }

    const allowed = await assertDirectContactAllowed(
      session.id,
      row.userId,
      null,
      null
    );
    if (!allowed.ok) {
      return NextResponse.json(
        {
          error: allowed.error,
          code: "code" in allowed ? allowed.code : undefined,
        },
        { status: allowed.status }
      );
    }

    const thread = await getOrCreateDirectThread({
      meId: session.id,
      peerId: row.userId,
    });
    const body = encodeStoryReply(id, row.caption || "", parsed.body);
    const attachmentUrl =
      row.mediaUrl && isAllowedMediaUrl(row.mediaUrl) ? row.mediaUrl : null;
    const message = await prisma.directMessage.create({
      data: {
        threadId: thread.id,
        senderId: session.id,
        body,
        attachmentUrl,
      },
    });
    await prisma.directThread.update({
      where: { id: thread.id },
      data: { lastMessageAt: message.createdAt },
    });

    try {
      await prisma.memberStatusView.upsert({
        where: {
          statusId_viewerId: { statusId: id, viewerId: session.id },
        },
        create: { statusId: id, viewerId: session.id },
        update: { updatedAt: new Date() },
      });
    } catch {
      /* optional */
    }

    await notifyUser({
      userId: row.userId,
      type: "DIRECT_MESSAGE",
      title: `Message de ${session.displayName || "Un membre"}`,
      body: messageNotificationText(parsed.body),
      href: conversationPath(thread.id, thread.channel),
      data: { threadId: thread.id, storyId: id },
    });

    return NextResponse.json(
      { threadId: thread.id, messageId: message.id },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Message invalide." },
        { status: 400 }
      );
    }
    console.error("[member-status] reply", error);
    return NextResponse.json({ error: "Impossible d’envoyer la réponse" }, { status: 500 });
  }
}
