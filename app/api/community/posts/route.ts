import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  attachmentFromImageUrl,
  type CommunityAttachment,
} from "@/lib/community";
import { loadAuthorConnections } from "@/lib/connections";
import { prisma } from "@/lib/prisma";
import { purgeNonLyftCommunityPosts } from "@/lib/purge-non-lyft-community";
import {
  openRequestDateWhere,
  startOfTodayUtc,
} from "@/lib/listing-freshness";
import {
  lyftCardTitle,
  lyftFeedKind,
  lyftFromRequest,
  lyftFromTripNotes,
} from "@/lib/lyft";
import {
  mapsPreviewPath,
  parseRouteFromText,
} from "@/lib/route-geo";
import {
  parseQuoteFromText,
  type QuoteBreakdown,
} from "@/lib/quote";
import { lyftCardBody, publicListingNotes } from "@/lib/encoded-notes";
import { formatMoney } from "@/lib/utils";
import { parseCarrierFromNotes } from "@/lib/vehicle-notes";
import { toReadableMediaUrl } from "@/lib/storage";
import {
  buildTripListing,
  listingGuests,
  LISTING_CONFIRMED,
  LISTING_PENDING,
  type ListingCard,
} from "@/lib/listing-card";
import { publicContactVerified } from "@/lib/kyc-policy";
import { shownMemberName } from "@/lib/member-code";
import { prismaSearchNeedles } from "@/lib/member-search";
import {
  communityMemberToFeedItem,
  searchCommunityMembers,
} from "@/lib/community-members";
import {
  communitySourceKey,
  parseCommunityFeedId,
} from "@/lib/community-source";

function fareLineForViewer(
  fare: QuoteBreakdown | null,
  opts: { isAdmin: boolean; perspective: "partner" | "client" }
) {
  if (!fare) return null;
  if (opts.isAdmin) {
    return `${fare.clientPays} · ${fare.partnerEarns} · Rfacto ${fare.rfactoFee} ${fare.currency}`;
  }
  const amount =
    opts.perspective === "partner" ? fare.partnerEarns : fare.clientPays;
  return formatMoney(amount, fare.currency);
}

type FeedAuthor = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bannerUrl: string | null;
  bio: string | null;
  country: string | null;
  verified: boolean;
  ratingAvg: number;
  ratingCount: number;
  connectionCount: number;
  connectedByMe: boolean;
};

type FeedItem = {
  id: string;
  kind: string;
  title: string | null;
  body: string;
  attachments: CommunityAttachment[];
  createdAt: Date | string;
  updatedAt?: Date | string;
  href: string | null;
  source: "post" | "service" | "shop" | "trip" | "parcel" | "job" | "meet";
  author: FeedAuthor;
  isOwner: boolean;
  viewCount: number;
  commentCount: number;
  listing?: ListingCard | null;
  fromCity?: string | null;
  toCity?: string | null;
};

function toFeedAuthor(
  user: {
    id: string;
    displayName: string;
    avatarUrl: string | null;
    bannerUrl?: string | null;
    bio: string | null;
    country: string | null;
    kycStatus: string;
    ratingAvg: number;
    ratingCount: number;
    memberCode?: string | null;
    email?: string | null;
  },
  country?: string | null
): FeedAuthor {
  return {
    id: user.id,
    displayName: shownMemberName(user),
    avatarUrl: toReadableMediaUrl(user.avatarUrl),
    bannerUrl: toReadableMediaUrl(user.bannerUrl ?? null),
    bio: user.bio,
    country: user.country ?? country ?? null,
    verified: publicContactVerified(user.kycStatus === "VERIFIED"),
    ratingAvg: user.ratingAvg,
    ratingCount: user.ratingCount,
    connectionCount: 0,
    connectedByMe: false,
  };
}

const AUTHOR_SELECT = {
  id: true,
  displayName: true,
  avatarUrl: true,
  bannerUrl: true,
  bio: true,
  country: true,
  phone: true,
  email: true,
  memberCode: true,
  kycStatus: true,
  ratingAvg: true,
  ratingCount: true,
} as const;

function wantsMarketplace(filter: string, itemKind: string) {
  if (filter === "PEOPLE") return false;
  if (!filter || filter === "ALL") return true;
  if (filter === "PARCEL" || filter === "RIDE") return filter === itemKind;
  return filter === itemKind;
}

function containsInsensitive(term: string) {
  return { contains: term, mode: "insensitive" as const };
}

function citySearchWhere(
  q: string,
  extra?: "notes" | "description"
) {
  const needles = prismaSearchNeedles(q);
  if (!needles.length) return {};
  return {
    OR: needles.flatMap((term) => {
      const contains = containsInsensitive(term);
      return [
        { fromCity: contains },
        { toCity: contains },
        { fromCountry: contains },
        { toCountry: contains },
        { user: { displayName: contains } },
        { user: { memberCode: contains } },
        ...(extra === "notes" ? [{ notes: contains }] : []),
        ...(extra === "description" ? [{ description: contains }] : []),
      ];
    }),
  };
}

export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const kind = (searchParams.get("kind") ?? "").trim().toUpperCase();
  const cityQ = (
    searchParams.get("q") ??
    searchParams.get("city") ??
    ""
  ).trim();
  const take = Math.min(
    Math.max(Number(searchParams.get("limit") ?? 40) || 40, 1),
    80
  );

  const lyfts: FeedItem[] = [];
  const peopleOnly = kind === "PEOPLE";

  try {
  await purgeNonLyftCommunityPosts().catch((error) => {
    console.error("[purge-non-lyft-community]", error);
  });
  const tripCityWhere = citySearchWhere(cityQ, "notes");
  const parcelCityWhere = citySearchWhere(cityQ, "description");
  const [lyftTrips, lyftParcels] = peopleOnly
    ? [[], []]
    : await Promise.all([
    prisma.trip.findMany({
      where: {
        status: { in: ["OPEN", "FULL"] },
        archivedAt: null,
        AND: [
          {
            OR: [
              { arriveAt: { gte: startOfTodayUtc() } },
              { departAt: { gte: startOfTodayUtc() } },
              { createdAt: { gte: new Date(Date.now() - 14 * 86400000) } },
            ],
          },
          ...(cityQ ? [tripCityWhere] : []),
        ],
      },
      include: {
        user: { select: AUTHOR_SELECT },
        bookings: {
          where: {
            status: {
              in: [...LISTING_CONFIRMED, ...LISTING_PENDING],
            },
          },
          select: {
            status: true,
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
            trip: {
              select: {
                user: {
                  select: { id: true, displayName: true, avatarUrl: true },
                },
              },
            },
          },
          take: 24,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.parcelRequest.findMany({
      where: {
        status: "OPEN",
        archivedAt: null,
        needType: "PARCEL",
        AND: [openRequestDateWhere(), ...(cityQ ? [parcelCityWhere] : [])],
      },
      include: {
        user: { select: AUTHOR_SELECT },
        bookings: {
          where: {
            status: {
              in: [...LISTING_CONFIRMED, ...LISTING_PENDING],
            },
          },
          select: {
            status: true,
            sender: {
              select: { id: true, displayName: true, avatarUrl: true },
            },
            trip: {
              select: {
                user: {
                  select: { id: true, displayName: true, avatarUrl: true },
                },
              },
            },
          },
          take: 24,
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  for (const trip of lyftTrips) {
    const meta = lyftFromTripNotes(trip.notes);
    const itemKind = lyftFeedKind(meta);
    if (!wantsMarketplace(kind, itemKind)) continue;
    const route = parseRouteFromText(trip.notes);
    const { notes, vehiclePhotoUrl } = publicListingNotes(trip.notes);
    const fare = parseQuoteFromText(trip.notes);
    const mapAttachment = route
      ? {
          url: mapsPreviewPath(route),
          name: "itineraire",
          contentType: "image/png",
          size: 0,
        }
      : null;
    const vehiclePhoto = attachmentFromImageUrl(vehiclePhotoUrl, "vehicule");
    lyfts.push({
      id: `trip:${trip.id}`,
      kind: itemKind,
      title: lyftCardTitle(
        route?.from.city ?? trip.fromCity,
        route?.to.city ?? trip.toCity,
        meta
      ),
      body: lyftCardBody({
        fromLabel: route?.from.address || trip.fromCity,
        toLabel: route?.to.address || trip.toCity,
        unitsLine:
          meta.kind === "course"
            ? `${trip.weightKg} place(s)`
            : `${trip.weightKg} kg`,
        fareLine: fareLineForViewer(fare, {
          isAdmin: session.role === "ADMIN",
          perspective: trip.userId === session.id ? "partner" : "client",
        }),
        notes: notes || trip.acceptedGoods || "",
      }),
      attachments: [mapAttachment, vehiclePhoto].filter(
        (item): item is CommunityAttachment => Boolean(item)
      ),
      createdAt: trip.createdAt,
      href: `/trips/${trip.id}`,
      source: "trip",
      author: toFeedAuthor(trip.user, trip.fromCountry),
      isOwner: trip.userId === session.id,
      viewCount: 0,
      commentCount: 0,
      fromCity: route?.from.city ?? trip.fromCity,
      toCity: route?.to.city ?? trip.toCity,
      listing: buildTripListing({
        id: trip.id,
        kind: meta.kind,
        weightKg: trip.weightKg,
        departAt: trip.departAt,
        distanceKm: route?.distanceKm ?? null,
        durationMin: route?.durationMin ?? null,
        priceLabel: fareLineForViewer(fare, {
          isAdmin: session.role === "ADMIN",
          perspective: trip.userId === session.id ? "partner" : "client",
        }),
        vehicleLabel:
          parseCarrierFromNotes(trip.notes).commercial?.company?.trim() || null,
        guests: listingGuests(
          trip.bookings.map((row) => ({
            status: row.status,
            person: row.sender,
          })),
          toReadableMediaUrl
        ),
      }),
    });
  }

  for (const parcel of lyftParcels) {
    const meta = lyftFromRequest(parcel.orderSide, parcel.description);
    const itemKind = lyftFeedKind(meta);
    if (!wantsMarketplace(kind, itemKind)) continue;
    let photos: string[] = [];
    try {
      const parsed = JSON.parse(parcel.photosJson || "[]") as unknown;
      if (Array.isArray(parsed)) {
        photos = parsed.filter((p): p is string => typeof p === "string");
      }
    } catch {
      photos = [];
    }
    const cover = photos[0] ?? null;
    const attachment = attachmentFromImageUrl(
      cover,
      `${parcel.fromCity}-${parcel.toCity}`
    );
    const route = parseRouteFromText(parcel.description);
    const fare = parseQuoteFromText(parcel.description);
    const { notes } = publicListingNotes(parcel.description);
    const mapAttachment = route
      ? {
          url: mapsPreviewPath(route),
          name: "itineraire",
          contentType: "image/png",
          size: 0,
        }
      : null;
    lyfts.push({
      id: `parcel:${parcel.id}`,
      kind: itemKind,
      title: lyftCardTitle(
        route?.from.city ?? parcel.fromCity,
        route?.to.city ?? parcel.toCity,
        meta
      ),
      body: lyftCardBody({
        fromLabel: route?.from.address || parcel.fromCity,
        toLabel: route?.to.address || parcel.toCity,
        unitsLine:
          meta.kind === "course"
            ? `${parcel.weightKg} place(s)`
            : `${parcel.weightKg} kg`,
        fareLine: fareLineForViewer(fare, {
          isAdmin: session.role === "ADMIN",
          perspective: parcel.userId === session.id ? "client" : "partner",
        }),
        notes,
      }),
      attachments: [mapAttachment, attachment].filter(
        (item): item is CommunityAttachment => Boolean(item)
      ),
      createdAt: parcel.createdAt,
      href: `/requests/${parcel.id}`,
      source: "parcel",
      author: toFeedAuthor(parcel.user, parcel.fromCountry),
      isOwner: parcel.userId === session.id,
      fromCity: route?.from.city ?? parcel.fromCity,
      toCity: route?.to.city ?? parcel.toCity,
      listing: buildTripListing({
        id: parcel.id,
        resource: "parcel",
        kind: meta.kind,
        weightKg: parcel.weightKg,
        departAt: parcel.desiredDate ?? parcel.createdAt,
        distanceKm: route?.distanceKm ?? null,
        durationMin: route?.durationMin ?? null,
        priceLabel: fareLineForViewer(fare, {
          isAdmin: session.role === "ADMIN",
          perspective: parcel.userId === session.id ? "client" : "partner",
        }),
        guests: listingGuests(
          parcel.bookings.map((row) => ({
            status: row.status,
            person: row.trip.user,
          })),
          toReadableMediaUrl
        ),
      }),
      viewCount: 0,
      commentCount: 0,
    });
  }

  lyfts.sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  let members: FeedItem[] = [];
  if (peopleOnly || cityQ) {
    try {
      const people = await searchCommunityMembers(
        cityQ,
        peopleOnly || cityQ ? 80 : 24
      );
      members = people.map((person) =>
        communityMemberToFeedItem(person, session.id)
      );
    } catch (error) {
      console.error("Community member directory skipped:", error);
    }
  }

  const visible = (
    peopleOnly ? members : [...members, ...lyfts]
  ).slice(0, take);
  const connMap = await loadAuthorConnections(
    session.id,
    visible.map((p) => p.author.id)
  );
  for (const item of visible) {
    const stats = connMap.get(item.author.id);
    if (stats) {
      item.author.connectionCount = stats.connectionCount;
      item.author.connectedByMe = stats.connectedByMe;
    }
  }

  const listingKeys = visible
    .map((p) => parseCommunityFeedId(p.id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .map((p) => communitySourceKey(p.source, p.sourceId));
  if (listingKeys.length > 0) {
    try {
      const threads = await prisma.communityPost.findMany({
        where: { sourceKey: { in: listingKeys }, status: "OPEN" },
        select: {
          sourceKey: true,
          _count: { select: { comments: true } },
        },
      });
      const countByKey = new Map(
        threads.map((t) => [t.sourceKey, t._count.comments])
      );
      for (const item of visible) {
        const parsed = parseCommunityFeedId(item.id);
        if (!parsed) continue;
        item.commentCount =
          countByKey.get(communitySourceKey(parsed.source, parsed.sourceId)) ?? 0;
      }
    } catch (error) {
      console.error("Community listing comment counts skipped:", error);
    }
  }

  return NextResponse.json({
    posts: visible,
  });
  } catch (error) {
    console.error("[community feed]", error);
    return NextResponse.json(
      { error: "Impossible de charger la communauté", posts: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  if (session.status === "SUSPENDED") {
    return NextResponse.json({ error: "Compte suspendu" }, { status: 403 });
  }

  return NextResponse.json(
    {
      error:
        "La communauté n’accepte que les colis et les courses. Publiez un trajet ou une commande.",
    },
    { status: 400 }
  );
}
