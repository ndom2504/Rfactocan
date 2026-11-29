import type { CommunityPostKind } from "@prisma/client";
import { type CommunityAttachment } from "@/lib/community";
import { parseCommunityFeedId } from "@/lib/community-source";
import { prisma } from "@/lib/prisma";

export type ListingThread = {
  authorId: string;
  kind: CommunityPostKind;
  title: string;
  body: string;
  attachments: CommunityAttachment[];
  href: string;
};

export async function listingFromFeedId(
  source: ReturnType<typeof parseCommunityFeedId>
): Promise<ListingThread | null> {
  if (!source) return null;
  const { source: type, sourceId } = source;

  if (type === "service" || type === "shop") {
    return null;
  }

  if (type === "trip") {
    const trip = await prisma.trip.findFirst({
      where: { id: sourceId, status: "OPEN" },
      select: {
        userId: true,
        fromCity: true,
        toCity: true,
        weightKg: true,
        departAt: true,
      },
    });
    if (!trip) return null;
    return {
      authorId: trip.userId,
      kind: "OPPORTUNITY",
      title: `${trip.fromCity} → ${trip.toCity}`,
      body:
        [
          trip.weightKg != null ? `Capacité ${trip.weightKg} kg` : null,
          trip.departAt
            ? `Départ ${new Date(trip.departAt).toLocaleDateString("fr-CA")}`
            : null,
        ]
          .filter(Boolean)
          .join(" · ") || "Voyage publié sur Rfacto",
      attachments: [],
      href: `/trips/${sourceId}`,
    };
  }

  if (type === "parcel") {
    const req = await prisma.parcelRequest.findFirst({
      where: { id: sourceId, status: "OPEN", needType: "PARCEL" },
      select: {
        userId: true,
        fromCity: true,
        toCity: true,
        weightKg: true,
        description: true,
      },
    });
    if (!req) return null;
    return {
      authorId: req.userId,
      kind: "OPPORTUNITY",
      title: `${req.fromCity} → ${req.toCity}`,
      body: [
        req.weightKg ? `${req.weightKg} kg` : null,
        req.description?.slice(0, 280) || null,
      ]
        .filter(Boolean)
        .join(" · ") || "Besoin d’expédition",
      attachments: [],
      href: `/requests/${sourceId}`,
    };
  }

  return null;
}
