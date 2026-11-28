import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { travelerCanReceivePayments } from "@/lib/connect";
import { bookingLane } from "@/lib/booking-lane";
import { encodeFareOffer } from "@/lib/fare-offer";
import { fareSnapshotFromJson } from "@/lib/booking-lane";
import { userSatisfiesKyc } from "@/lib/kyc-policy";
import { notifyUserBackground } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { isStripeConfigured } from "@/lib/stripe";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  amount: z.coerce.number().positive().max(100000),
});

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { id } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      trip: { include: { user: true } },
      request: true,
      sender: true,
    },
  });
  if (!booking) {
    return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
  }
  const isTraveler = booking.trip.userId === session.id;
  const isSender = booking.senderId === session.id;
  if (!isTraveler && !isSender) {
    return NextResponse.json(
      { error: "Seules les deux parties peuvent proposer un tarif." },
      { status: 403 }
    );
  }
  if (!["PROPOSED", "AWAITING_PAYMENT"].includes(booking.status)) {
    return NextResponse.json(
      { error: "Le tarif ne peut plus être proposé à ce stade." },
      { status: 400 }
    );
  }

  if (isStripeConfigured() && isTraveler) {
    const traveler = booking.trip.user;
    if (!userSatisfiesKyc(traveler)) {
      return NextResponse.json(
        {
          error:
            "Vérifiez votre identité (KYC) avant d’envoyer une demande de paiement.",
          code: "KYC_REQUIRED",
        },
        { status: 400 }
      );
    }
    if (!travelerCanReceivePayments(traveler)) {
      return NextResponse.json(
        {
          error:
            "Configurez la réception de vos gains (Stripe) dans Profil avant de proposer un tarif.",
          code: "CONNECT_REQUIRED",
        },
        { status: 400 }
      );
    }
  }

  let body: z.infer<typeof schema>;
  try {
    body = schema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Montant invalide" },
        { status: 400 }
      );
    }
    throw error;
  }

  const lane = bookingLane(booking);
  const units = Math.max(0.01, lane.weightKg || 1);
  const perUnit = Math.round((body.amount / units) * 100) / 100;
  const currency = (booking.trip.currency || "CAD").toUpperCase();
  const caption = `Proposition de tarif : ${body.amount} ${currency}`;

  const prevSnap = fareSnapshotFromJson(booking.fareSnapshotJson) ?? {};
  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: {
        bookingId: id,
        senderId: session.id,
        body: encodeFareOffer(
          { amount: body.amount, currency, units, perUnit },
          caption
        ),
      },
      include: {
        sender: {
          select: {
            id: true,
            displayName: true,
            avatarUrl: true,
            lastSeenAt: true,
          },
        },
      },
    }),
    prisma.booking.update({
      where: { id },
      data: {
        offeredPricePerKg: perUnit,
        fareSnapshotJson: JSON.stringify({
          ...prevSnap,
          clientPays: body.amount,
          listedUnitPrice: perUnit,
          units,
          currency,
        }),
        updatedAt: new Date(),
      },
    }),
  ]);

  notifyUserBackground({
    userId: isTraveler ? booking.senderId : booking.trip.userId,
    type: "price_offer",
    title: "Proposition de tarif",
    body: `${session.displayName} propose ${body.amount} ${currency}`,
    href: `/bookings/${id}`,
    eventKey: `booking:${id}:FARE_OFFER:${body.amount}`,
  });

  return NextResponse.json({ message, amount: body.amount, currency }, { status: 201 });
}
