import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { loadAuthorConnections } from "@/lib/connections";
import {
  communityMemberToFeedItem,
  searchCommunityMembers,
} from "@/lib/community-members";

export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  const take = Math.min(
    Math.max(Number(searchParams.get("limit") ?? 40) || 40, 1),
    80
  );

  try {
    const people = await searchCommunityMembers(q, take);
    const posts = people.map((person) =>
      communityMemberToFeedItem(person, session.id)
    );
    const connMap = await loadAuthorConnections(
      session.id,
      posts.map((p) => p.author.id)
    );
    for (const item of posts) {
      const stats = connMap.get(item.author.id);
      if (stats) {
        item.author.connectionCount = stats.connectionCount;
        item.author.connectedByMe = stats.connectedByMe;
      }
    }
    return NextResponse.json({ posts });
  } catch (error) {
    console.error("[members search]", error);
    return NextResponse.json({ posts: [], error: "Recherche membres impossible" }, { status: 200 });
  }
}
