import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { SEAT_HOLDING_STATUSES } from "@/lib/booking-lane";
import {
  lastSeatConflict,
  remainingSeats,
  tripOfferedSeats,
} from "@/lib/seat-occupancy";
import { coursePricingEngine } from "@/lib/course-pricing";
import { lyftFromTripNotes } from "@/lib/lyft";
import { notifyUserBackground } from "@/lib/notifications";
import { loadPricingConfig } from "@/lib/pricing-store";
import { prisma } from "@/lib/prisma";
import { parseRouteFromText } from "@/lib/route-geo";
import { recordBookingEvent, statusEventLabel } from "@/lib/tracking";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  seats: z.coerce.number().int().min(1).max(8).optional(),
});

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const { id: tripId } = await params;
    const body = bodySchema.parse(await request.json().catch(() => ({})));
    const want = body.seats ?? 1;

    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Trip" WHERE id = ${tripId} FOR UPDATE`;
      const trip = await tx.trip.findUnique({
        where: { id: tripId },
        include: { user: { select: { id: true, displayName: true } } },
      });
      if (!trip) {
        return { error: "Voyage introuvable", status: 404 as const };
      }
      if (trip.archivedAt || trip.status === "CANCELLED") {
        return { error: "Voyage indisponible.", status: 400 as const };
      }
      if (trip.userId === session.id) {
        return {
          error: "Vous ne pouvez pas réserver votre propre trajet.",
          status: 400 as const,
        };
      }
      const meta = lyftFromTripNotes(trip.notes);
      if (meta.kind !== "course") {
        return {
          error: "Ce trajet n’accepte pas de réservation de places.",
          status: 400 as const,
        };
      }
      if (trip.status !== "OPEN" && trip.status !== "FULL") {
        return { error: "Voyage non disponible.", status: 400 as const };
      }

      const duplicate = await tx.booking.findFirst({
        where: {
          tripId,
          senderId: session.id,
          requestId: null,
          status: { in: [...SEAT_HOLDING_STATUSES] },
        },
        select: { id: true },
      });
      if (duplicate) {
        return {
          error: "Vous avez déjà une réservation sur ce trajet.",
          code: "DUPLICATE",
          status: 409 as const,
        };
      }

      const held = await tx.booking.aggregate({
        where: {
          tripId,
          requestId: null,
          status: { in: [...SEAT_HOLDING_STATUSES] },
        },
        _sum: { seatsCount: true },
      });
      const offered = tripOfferedSeats(trip.weightKg);
      const taken = held._sum.seatsCount ?? 0;
      const remaining = remainingSeats(offered, taken);
      if (lastSeatConflict(want, remaining)) {
        return {
          error: "Il ne reste plus assez de places.",
          code: "LAST_SEAT",
          remaining,
          status: 409 as const,
        };
      }

      const route = parseRouteFromText(trip.notes);
      const config = await loadPricingConfig();
      const priced = coursePricingEngine({
        distanceKm: route?.distanceKm ?? 0,
        seats: want,
        listedSeats: offered,
        config,
      });
      const snapshot = {
        kind: "course",
        currency: trip.currency || "CAD",
        seats: priced.seats,
        listedSeats: priced.listedSeats,
        contributionCad: priced.contributionCad,
        bookingFeeCad: priced.bookingFeeCad,
        clientPays: priced.clientPaysCad,
        partnerEarns: priced.partnerCad,
        rfactoFee: priced.commissionCad,
        takeRate: priced.takeRate,
        listedUnitPrice: priced.perSeatContributionCad,
      };

      const booking = await tx.booking.create({
        data: {
          requestId: null,
          tripId,
          senderId: session.id,
          proposedBy: "SENDER",
          status: "PROPOSED",
          seatsCount: want,
          fareSnapshotJson: JSON.stringify(snapshot),
        },
      });
      await recordBookingEvent(tx, {
        bookingId: booking.id,
        type: "STATUS",
        status: "PROPOSED",
        label: statusEventLabel("PROPOSED"),
        actorId: session.id,
        meta: { tripId, seats: want, kind: "course" },
      });

      if (taken + want >= offered && trip.status === "OPEN") {
        await tx.trip.update({
          where: { id: tripId },
          data: { status: "FULL" },
        });
      }

      return { booking, trip };
    });

    if ("error" in result) {
      return NextResponse.json(
        {
          error: result.error,
          ...(result.code ? { code: result.code } : {}),
          ...("remaining" in result ? { remaining: result.remaining } : {}),
        },
        { status: result.status }
      );
    }

    notifyUserBackground({
      userId: result.trip.userId,
      type: "booking_proposed",
      title: "Nouvelle réservation de place",
      body: `${session.displayName} · ${result.trip.fromCity} → ${result.trip.toCity}`,
      href: `/bookings/${result.booking.id}`,
      eventKey: `booking:${result.booking.id}:SEAT_RESERVED`,
    });

    return NextResponse.json({ booking: result.booking }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message }, { status: 400 });
    }
    console.error(error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
