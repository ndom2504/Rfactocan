import { summarizeReactions, type ReactionSummary } from "@/lib/dm-reactions";
import { prisma } from "@/lib/prisma";

export type StoryViewerRow = {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  viewedAt: string;
  emoji: string | null;
};

export type StoryEngagement = {
  viewCount: number;
  myEmoji: string | null;
  reactions: ReactionSummary[];
  viewers: StoryViewerRow[] | null;
};

export function encodeStoryReply(
  statusId: string,
  excerpt: string,
  body: string
) {
  const clip = excerpt.replace(/[|⟧\n]/g, " ").trim().slice(0, 60) || "Story";
  return `⟦rf-reply|${statusId}|Story|${clip}⟧\n${body.trim()}`;
}

export async function loadStoryEngagement(input: {
  statusId: string;
  meId: string;
  ownerId: string;
}): Promise<StoryEngagement> {
  const isOwner = input.meId === input.ownerId;
  let viewCount = 0;
  let myEmoji: string | null = null;
  let reactions: ReactionSummary[] = [];
  let viewers: StoryViewerRow[] | null = isOwner ? [] : null;

  try {
    viewCount = await prisma.memberStatusView.count({
      where: { statusId: input.statusId },
    });
  } catch {
    /* table may be missing until neon-member-status-engagement.sql */
  }

  try {
    const rows = await prisma.memberStatusReaction.findMany({
      where: { statusId: input.statusId },
      select: { statusId: true, userId: true, emoji: true },
    });
    reactions = summarizeReactions(
      rows.map((r) => ({
        messageId: r.statusId,
        userId: r.userId,
        emoji: r.emoji,
      })),
      input.meId
    )[input.statusId] ?? [];
    myEmoji = reactions.find((r) => r.mine)?.emoji ?? null;
  } catch {
    /* table may be missing */
  }

  if (isOwner) {
    try {
      const viewRows = await prisma.memberStatusView.findMany({
        where: { statusId: input.statusId },
        orderBy: { updatedAt: "desc" },
        take: 200,
        include: {
          viewer: {
            select: { id: true, displayName: true, avatarUrl: true },
          },
        },
      });
      const emojiByUser = new Map<string, string>();
      try {
        const reactionRows = await prisma.memberStatusReaction.findMany({
          where: { statusId: input.statusId },
          select: { userId: true, emoji: true },
        });
        for (const row of reactionRows) emojiByUser.set(row.userId, row.emoji);
      } catch {
        /* ignore */
      }
      viewers = viewRows.map((row) => ({
        userId: row.viewer.id,
        displayName: row.viewer.displayName,
        avatarUrl: row.viewer.avatarUrl,
        viewedAt: row.updatedAt.toISOString(),
        emoji: emojiByUser.get(row.viewer.id) ?? null,
      }));
      viewCount = viewers.length;
    } catch {
      viewers = [];
    }
  }

  return { viewCount, myEmoji, reactions, viewers };
}

export async function syncStoryViewCount(statusId: string) {
  try {
    const n = await prisma.memberStatusView.count({ where: { statusId } });
    await prisma.memberStatus.update({
      where: { id: statusId },
      data: { viewCount: n },
    });
    return n;
  } catch {
    return null;
  }
}
