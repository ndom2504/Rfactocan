import { prisma } from "@/lib/prisma";
import {
  foldSearchText,
  memberMatchesSearch,
  prismaSearchNeedles,
  rankMemberSearch,
  type MemberSearchPerson,
} from "@/lib/member-search";
import { shownMemberName } from "@/lib/member-code";
import { toReadableMediaUrl } from "@/lib/storage";
import { publicContactVerified } from "@/lib/kyc-policy";

const MEMBER_SELECT = {
  id: true,
  displayName: true,
  avatarUrl: true,
  bannerUrl: true,
  bio: true,
  country: true,
  email: true,
  memberCode: true,
  agentCode: true,
  kycStatus: true,
  ratingAvg: true,
  ratingCount: true,
  createdAt: true,
} as const;

export type CommunityMemberRow = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  country: string | null;
  email: string | null;
  memberCode: string | null;
  agentCode: string | null;
  kycStatus: string;
  ratingAvg: number;
  ratingCount: number;
  createdAt: Date;
};

function personNeedles(term: string) {
  return prismaSearchNeedles(term).filter((needle) => needle.length >= 1);
}

function nameWhere(term: string) {
  const needles = personNeedles(term);
  if (!needles.length) return {};
  return {
    OR: needles.flatMap((needle) => {
      const contains = { contains: needle, mode: "insensitive" as const };
      return [
        { displayName: contains },
        { memberCode: contains },
        { agentCode: contains },
      ];
    }),
  };
}

const notBotEmail = {
  NOT: { email: { endsWith: "@rfacto.local" } },
};

export async function searchCommunityMembers(
  term: string,
  take: number
): Promise<CommunityMemberRow[]> {
  const q = term.trim();
  const limit = Math.min(Math.max(take || 40, 1), 80);
  const where = {
    status: "ACTIVE" as const,
    ...notBotEmail,
    ...(q ? nameWhere(q) : { memberCode: { not: null } }),
  };

  let rows: CommunityMemberRow[] = [];
  try {
    rows = await prisma.user.findMany({
      where,
      select: MEMBER_SELECT,
      orderBy: { displayName: "asc" },
      take: q ? 200 : limit,
    });
  } catch (error) {
    console.error("[community members] prisma search failed", error);
    try {
      rows = await prisma.user.findMany({
        where: {
          status: "ACTIVE",
          ...notBotEmail,
          ...(q
            ? {
                OR: [
                  {
                    displayName: {
                      contains: q,
                      mode: "insensitive",
                    },
                  },
                  {
                    memberCode: {
                      contains: q,
                      mode: "insensitive",
                    },
                  },
                ],
              }
            : {}),
        },
        select: MEMBER_SELECT,
        orderBy: { displayName: "asc" },
        take: q ? 200 : limit,
      });
    } catch (fallbackError) {
      console.error("[community members] fallback search failed", fallbackError);
    }
  }

  if (q) {
    try {
      const folded = foldSearchText(q);
      if (folded) {
        const like = `%${folded}%`;
        const extraIds = await prisma.$queryRaw<{ id: string }[]>`
          SELECT id FROM "User"
          WHERE status = 'ACTIVE'
            AND email NOT LIKE '%@rfacto.local'
            AND (
              translate(
                lower("displayName"),
                'àáâäãåèéêëìíîïòóôöõùúûüçñýÿ',
                'aaaaaaeeeeiiiiooooouuuucnyy'
              ) LIKE ${like}
              OR lower(coalesce("memberCode", '')) LIKE ${like}
            )
          LIMIT 80
        `;
        const have = new Set(rows.map((row) => row.id));
        const missing = extraIds.map((row) => row.id).filter((id) => !have.has(id));
        if (missing.length) {
          const extra = await prisma.user.findMany({
            where: { id: { in: missing } },
            select: MEMBER_SELECT,
          });
          rows = [...rows, ...extra];
        }
      }
    } catch (error) {
      console.error("[community members] folded sql search skipped", error);
    }
  }

  const matched = q
    ? rows.filter((row) =>
        memberMatchesSearch(row as MemberSearchPerson, q)
      )
    : rows;

  matched.sort((a, b) => {
    const rank =
      rankMemberSearch(a as MemberSearchPerson, q) -
      rankMemberSearch(b as MemberSearchPerson, q);
    if (rank !== 0) return rank;
    return a.displayName.localeCompare(b.displayName, "fr");
  });

  return matched.slice(0, limit);
}

export function communityMemberToFeedItem(
  person: CommunityMemberRow,
  sessionId: string
) {
  return {
    id: `member:${person.id}`,
    kind: "PEOPLE" as const,
    title: person.displayName,
    body: [
      person.memberCode ? `Identifiant : ${person.memberCode}` : "",
      "Ouvrez le profil pour lui écrire.",
    ]
      .filter(Boolean)
      .join("\n\n"),
    attachments: [],
    createdAt: person.createdAt,
    href: `/member/${person.id}`,
    source: "post" as const,
    author: {
      id: person.id,
      displayName: shownMemberName(person),
      avatarUrl: toReadableMediaUrl(person.avatarUrl),
      bannerUrl: toReadableMediaUrl(person.bannerUrl ?? null),
      bio: person.bio,
      country: person.country,
      verified: publicContactVerified(person.kycStatus === "VERIFIED"),
      ratingAvg: person.ratingAvg,
      ratingCount: person.ratingCount,
      connectionCount: 0,
      connectedByMe: false,
    },
    isOwner: person.id === sessionId,
    viewCount: 0,
    commentCount: 0,
  };
}
