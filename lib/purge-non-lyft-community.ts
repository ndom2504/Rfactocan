import { prisma } from "@/lib/prisma";

const KEEP_PREFIXES = ["trip:", "parcel:"] as const;

/**
 * Remove community posts that are not colis/course listing threads
 * (news, trends, shops, services, virtual ads, free-form announcements).
 */
export async function purgeNonLyftCommunityPosts() {
  const result = await prisma.communityPost.deleteMany({
    where: {
      OR: [
        { sourceKey: null },
        {
          AND: KEEP_PREFIXES.map((prefix) => ({
            NOT: { sourceKey: { startsWith: prefix } },
          })),
        },
      ],
    },
  });
  return result.count;
}

let ranThisProcess = false;

export async function purgeNonLyftCommunityPostsOnce() {
  if (ranThisProcess) return 0;
  ranThisProcess = true;
  try {
    return await purgeNonLyftCommunityPosts();
  } catch (error) {
    ranThisProcess = false;
    console.error("[purge-non-lyft-community]", error);
    return 0;
  }
}
