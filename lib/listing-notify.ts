import { notifyUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { scheduleBackground } from "@/lib/schedule";

const MAX_CORRIDOR = 80;

export function normPlace(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

export function sameCorridor(
  a: {
    fromCountry: string;
    fromCity: string;
    toCountry: string;
    toCity: string;
  },
  b: {
    fromCountry: string;
    fromCity: string;
    toCountry: string;
    toCity: string;
  }
) {
  if (normPlace(a.fromCountry) !== normPlace(b.fromCountry)) return false;
  if (normPlace(a.toCountry) !== normPlace(b.toCountry)) return false;
  return (
    normPlace(a.fromCity) === normPlace(b.fromCity) ||
    normPlace(a.toCity) === normPlace(b.toCity)
  );
}

export async function notifyCorridorForListing(input: {
  excludeUserId: string;
  listingId: string;
  kind: "trip" | "parcel";
  fromCountry: string;
  fromCity: string;
  toCountry: string;
  toCity: string;
  title: string;
  body: string;
  href: string;
}) {
  const lane = {
    fromCountry: input.fromCountry,
    fromCity: input.fromCity,
    toCountry: input.toCountry,
    toCity: input.toCity,
  };

  const ids = new Set<string>();

  if (input.kind === "trip") {
    const requests = await prisma.parcelRequest.findMany({
      where: {
        status: "OPEN",
        archivedAt: null,
        needType: "PARCEL",
        userId: { not: input.excludeUserId },
        fromCountry: { equals: input.fromCountry, mode: "insensitive" },
        toCountry: { equals: input.toCountry, mode: "insensitive" },
      },
      select: {
        userId: true,
        fromCountry: true,
        fromCity: true,
        toCountry: true,
        toCity: true,
      },
      take: 200,
    });
    for (const row of requests) {
      if (sameCorridor(lane, row)) ids.add(row.userId);
    }
  } else {
    const trips = await prisma.trip.findMany({
      where: {
        status: { in: ["OPEN", "FULL"] },
        archivedAt: null,
        userId: { not: input.excludeUserId },
        fromCountry: { equals: input.fromCountry, mode: "insensitive" },
        toCountry: { equals: input.toCountry, mode: "insensitive" },
      },
      select: {
        userId: true,
        fromCountry: true,
        fromCity: true,
        toCountry: true,
        toCity: true,
      },
      take: 200,
    });
    for (const row of trips) {
      if (sameCorridor(lane, row)) ids.add(row.userId);
    }
  }

  const recipients = [...ids].slice(0, MAX_CORRIDOR);
  const type =
    input.kind === "trip" ? "corridor_trip_published" : "corridor_parcel_published";

  await Promise.all(
    recipients.map((userId) =>
      notifyUser({
        userId,
        type,
        title: input.title,
        body: input.body,
        href: input.href,
        eventKey: `corridor:${input.kind}:${input.listingId}:user:${userId}`,
        data: { type, href: input.href, listingId: input.listingId },
      })
    )
  );
}

export function notifyCorridorForListingBackground(
  input: Parameters<typeof notifyCorridorForListing>[0]
) {
  scheduleBackground(notifyCorridorForListing(input));
}

export async function notifyTripPassengers(input: {
  tripId: string;
  excludeUserId?: string;
  type: string;
  title: string;
  body: string;
  href: string;
  eventKeySuffix: string;
}) {
  const bookings = await prisma.booking.findMany({
    where: {
      tripId: input.tripId,
      status: {
        in: [
          "PROPOSED",
          "AWAITING_PAYMENT",
          "ACCEPTED",
          "HANDED_OVER",
          "IN_TRANSIT",
        ],
      },
    },
    select: { id: true, senderId: true },
  });
  const seen = new Set<string>();
  for (const row of bookings) {
    if (row.senderId === input.excludeUserId || seen.has(row.senderId)) continue;
    seen.add(row.senderId);
    await notifyUser({
      userId: row.senderId,
      type: input.type,
      title: input.title,
      body: input.body,
      href: input.href,
      eventKey: `trip:${input.tripId}:${input.eventKeySuffix}:user:${row.senderId}`,
    });
  }
}

export function notifyTripPassengersBackground(
  input: Parameters<typeof notifyTripPassengers>[0]
) {
  scheduleBackground(notifyTripPassengers(input));
}
