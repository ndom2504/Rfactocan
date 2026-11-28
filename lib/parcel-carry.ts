import { travelerCanReceivePayments } from "@/lib/connect";
import { userSatisfiesKyc } from "@/lib/kyc-policy";
import { encodeLyftText, stripLyftText } from "@/lib/lyft";
import { prisma } from "@/lib/prisma";
import { parseQuoteFromText } from "@/lib/quote";
import {
  encodeNotesWithRoute,
  parseRouteFromText,
  stripRouteText,
} from "@/lib/route-geo";
import { isStripeConfigured } from "@/lib/stripe";
import { recordBookingEvent, statusEventLabel } from "@/lib/tracking";
import { normalizeTransportMode, normalizeTransportType } from "@/lib/transport";
import { openTripDateWhere } from "@/lib/listing-freshness";
import {
  emailBookingApplication,
} from "@/lib/email";
import { notifyUserBackground } from "@/lib/notifications";

export class CarryError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
  }
}

type SessionUser = {
  id: string;
  displayName: string;
  email?: string | null;
};

export async function carryParcelRequest(
  session: SessionUser,
  requestId: string
) {
  const parcel = await prisma.parcelRequest.findUnique({
    where: { id: requestId },
    include: { user: true },
  });
  if (!parcel) {
    throw new CarryError(404, "Demande introuvable");
  }
  if (parcel.needType && parcel.needType !== "PARCEL") {
    throw new CarryError(
      400,
      "Seuls les envois de colis peuvent être pris en charge par un chauffeur."
    );
  }
  if (parcel.status !== "OPEN") {
    throw new CarryError(400, "Cette demande n’est plus disponible.");
  }
  if (parcel.userId === session.id) {
    throw new CarryError(
      400,
      "Vous êtes l’expéditeur. Attendez qu’un chauffeur transporte le colis — ne réservez pas en chauffeur sur votre propre annonce."
    );
  }

  const existing = await prisma.booking.findFirst({
    where: {
      requestId,
      trip: { userId: session.id },
      status: { notIn: ["REFUSED", "CANCELLED"] },
    },
  });
  if (existing) {
    return { booking: existing, reused: true as const };
  }

  const driver = await prisma.user.findUnique({ where: { id: session.id } });
  if (!driver) {
    throw new CarryError(401, "Non authentifié");
  }
  if (isStripeConfigured()) {
    if (!userSatisfiesKyc(driver)) {
      throw new CarryError(
        400,
        "Vérifiez votre identité (KYC) avant de transporter un colis.",
        "KYC_REQUIRED"
      );
    }
    if (!travelerCanReceivePayments(driver)) {
      throw new CarryError(
        400,
        "Configurez la réception de vos gains dans Profil avant de transporter un colis.",
        "CONNECT_REQUIRED"
      );
    }
  }

  const route = parseRouteFromText(parcel.description);
  const fare = parseQuoteFromText(parcel.description);
  const now = new Date();
  const departAt =
    parcel.desiredDate && parcel.desiredDate.getTime() > now.getTime()
      ? parcel.desiredDate
      : now;
  const durationMin = Math.max(15, route?.durationMin ?? 60);
  const arriveAt = new Date(departAt.getTime() + durationMin * 60_000);

  let trip = await prisma.trip.findFirst({
    where: {
      userId: session.id,
      status: "OPEN",
      fromCity: parcel.fromCity,
      toCity: parcel.toCity,
      AND: [openTripDateWhere()],
    },
    orderBy: { departAt: "asc" },
  });

  if (!trip) {
    const mode = normalizeTransportMode(parcel.transportMode ?? "ROAD");
    const notes = encodeNotesWithRoute(
      encodeLyftText(stripLyftText(parcel.description), {
        kind: "colis",
        role: "carry",
      }),
      route
    );
    const goods =
      stripRouteText(stripLyftText(parcel.description)).slice(0, 180) ||
      "Colis";
    trip = await prisma.trip.create({
      data: {
        userId: session.id,
        fromCountry: parcel.fromCountry,
        fromCity: parcel.fromCity,
        toCountry: parcel.toCountry,
        toCity: parcel.toCity,
        departAt,
        arriveAt,
        weightKg: parcel.weightKg,
        pricePerKgCad: fare?.listedUnitPrice || 1,
        currency: fare?.currency ?? "CAD",
        transportMode: mode,
        transportType: normalizeTransportType(
          mode,
          parcel.transportType ?? "car"
        ),
        acceptedGoods: goods,
        notes,
        priceNegotiable: true,
      },
    });
  }

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        requestId: parcel.id,
        tripId: trip.id,
        senderId: parcel.userId,
        proposedBy: "TRAVELER",
        status: "PROPOSED",
        seatsCount: 1,
        fareSnapshotJson: fare ? JSON.stringify(fare) : null,
        goodsCertified: true,
        customsAcknowledged: true,
      },
    });
    await recordBookingEvent(tx, {
      bookingId: created.id,
      type: "STATUS",
      status: "PROPOSED",
      label: statusEventLabel("PROPOSED"),
      actorId: session.id,
      meta: {
        requestId: parcel.id,
        tripId: trip.id,
        proposedBy: "TRAVELER",
        carry: true,
      },
    });
    return created;
  });

  const lane = `${parcel.fromCity} → ${parcel.toCity}`;
  void emailBookingApplication({
    senderEmail: parcel.user.email,
    senderName: parcel.user.displayName,
    travelerName: session.displayName,
    route: lane,
    bookingId: booking.id,
  });
  notifyUserBackground({
    userId: parcel.userId,
    type: "booking_application",
    title: "Un chauffeur propose de transporter votre colis",
    body: `${session.displayName} · ${lane}`,
    href: `/bookings/${booking.id}`,
    eventKey: `booking:${booking.id}:APPLICATION`,
  });

  return { booking, reused: false as const };
}
