import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { travelerCanReceivePayments } from "@/lib/connect";
import { bookingLane } from "@/lib/booking-lane";
import { emailPaymentRequested } from "@/lib/email";
import { formatMoneyFromCents } from "@/lib/currency";
import { effectivePricePerKg } from "@/lib/negotiation";
import { notifyUserBackground } from "@/lib/notifications";
import { quotePaymentAmount } from "@/lib/payments/provider";
import { paymentDeadlineFrom } from "@/lib/payments/expiry";
import { userSatisfiesKyc } from "@/lib/kyc-policy";
import { prisma } from "@/lib/prisma";
import { isStripeConfigured } from "@/lib/stripe";
import { recordBookingEvent } from "@/lib/tracking";
import type { BookingStatus } from "@prisma/client";

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
  const session = await getSessionUser();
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
      payment: true,
    },
  });
  if (!booking) {
    return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
  }
  if (booking.senderId !== session.id) {
    return NextResponse.json(
      { error: "Seul le client peut accepter cette proposition." },
      { status: 403 }
    );
  }
  if (!["PROPOSED", "AWAITING_PAYMENT"].includes(booking.status)) {
    return NextResponse.json(
      { error: "Cette proposition ne peut plus être acceptée." },
      { status: 400 }
    );
  }
  if (booking.offeredPricePerKg == null && booking.trip.pricePerKgCad == null) {
    return NextResponse.json(
      { error: "Aucune proposition de tarif à accepter." },
      { status: 400 }
    );
  }

  const stripeOn = isStripeConfigured();
  if (stripeOn) {
    const traveler = booking.trip.user;
    if (!userSatisfiesKyc(traveler) || !travelerCanReceivePayments(traveler)) {
      return NextResponse.json(
        {
          error:
            "Le chauffeur n’a pas encore configuré la réception de ses gains.",
        },
        { status: 400 }
      );
    }
  }

  const nextStatus: BookingStatus =
    stripeOn && booking.status === "PROPOSED"
      ? "AWAITING_PAYMENT"
      : booking.status === "PROPOSED"
        ? "ACCEPTED"
        : booking.status;

  const updated = await prisma.booking.update({
    where: { id },
    data: {
      status: nextStatus,
      ...(nextStatus === "AWAITING_PAYMENT"
        ? {
            goodsCertified: true,
            customsAcknowledged: true,
            paymentExpiresAt: paymentDeadlineFrom(),
          }
        : nextStatus === "ACCEPTED" && booking.status === "PROPOSED"
          ? { goodsCertified: true, customsAcknowledged: true }
          : {}),
    },
  });

  const lane = bookingLane(booking);
  const route = `${lane.fromCity} → ${lane.toCity}`;
  const currency = booking.trip.currency || "CAD";
  const amountLabel = `${effectivePricePerKg(booking) * lane.weightKg} ${currency}`;

  await prisma.message.create({
    data: {
      bookingId: id,
      senderId: session.id,
      body: `Offre acceptée · ${amountLabel}`,
    },
  });

  if (nextStatus === "AWAITING_PAYMENT") {
    const corridor = await prisma.corridorConfig.findUnique({
      where: {
        fromCountry_toCountry: {
          fromCountry: lane.fromCountry,
          toCountry: lane.toCountry,
        },
      },
    });
    const payQuote = quotePaymentAmount({
      weightKg: lane.weightKg,
      pricePerKg: effectivePricePerKg(booking),
      tripCurrency: booking.trip.currency,
      preferredCurrency: booking.sender.preferredCurrency,
      fromCountry: lane.fromCountry,
      toCountry: lane.toCountry,
      corridorCurrency: corridor?.currency,
    });
    void emailPaymentRequested({
      senderEmail: booking.sender.email,
      senderName: booking.sender.displayName,
      travelerName: booking.trip.user.displayName,
      route,
      amountLabel: formatMoneyFromCents(payQuote.amountCents, payQuote.currency),
      bookingId: id,
      acceptedBySender: true,
    });
  }

  notifyUserBackground({
    userId: booking.trip.userId,
    type: "booking_update",
    title: "Proposition acceptée",
    body: `${session.displayName} a accepté le tarif · ${route}`,
    href: `/bookings/${id}`,
    eventKey: `booking:${id}:FARE_OFFER_ACCEPTED`,
  });

  await recordBookingEvent(prisma, {
    bookingId: id,
    type: "STATUS",
    label:
      nextStatus === "AWAITING_PAYMENT"
        ? "Tarif accepté — paiement en attente"
        : "Tarif accepté",
    actorId: session.id,
    meta: { status: nextStatus },
  }).catch(() => undefined);

  return NextResponse.json({ booking: updated, status: nextStatus });
}
