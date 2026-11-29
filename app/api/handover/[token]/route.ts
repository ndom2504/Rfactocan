import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { captureEscrowOnDelivery } from "@/lib/complete-delivery";
import { otpPhase } from "@/lib/handover";
import { notifyUser, notifyUserBackground } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { recordBookingEvent, statusEventLabel } from "@/lib/tracking";
import { bookingLane } from "@/lib/booking-lane";

type Params = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { token } = await params;
  const booking = await prisma.booking.findFirst({
    where: { handoverToken: token },
    include: {
      trip: {
        include: {
          user: { select: { id: true, displayName: true } },
        },
      },
      sender: { select: { id: true, displayName: true } },
      request: {
        select: { fromCity: true, toCity: true, weightKg: true },
      },
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "QR introuvable" }, { status: 404 });
  }

  const expired =
    !booking.handoverExpiresAt || booking.handoverExpiresAt < new Date();
  const isTraveler =
    booking.trip.userId === session.id || session.role === "ADMIN";
  const isParty =
    isTraveler ||
    booking.senderId === session.id ||
    session.role === "ADMIN";

  if (!isParty) {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }

  return NextResponse.json({
    booking: {
      id: booking.id,
      status: booking.status,
      fromCity: bookingLane(booking).fromCity,
      toCity: bookingLane(booking).toCity,
      weightKg: bookingLane(booking).weightKg,
      senderName: booking.sender.displayName,
      travelerName: booking.trip.user.displayName,
      expiresAt: booking.handoverExpiresAt,
      code: booking.handoverCode,
    },
    expired,
    canConfirm:
      isTraveler &&
      (booking.status === "ACCEPTED" || booking.status === "IN_TRANSIT") &&
      !expired,
    alreadyDone:
      booking.status === "DELIVERED" ||
      (booking.status === "HANDED_OVER" && !booking.handoverToken),
  });
}

export async function POST(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { token } = await params;
  const booking = await prisma.booking.findFirst({
    where: { handoverToken: token },
    include: {
      trip: {
        select: {
          userId: true,
          fromCity: true,
          toCity: true,
          fromCountry: true,
          toCountry: true,
          weightKg: true,
        },
      },
      request: { select: { fromCity: true, toCity: true, weightKg: true } },
      payment: { select: { status: true } },
    },
  });

  if (!booking) {
    return NextResponse.json({ error: "QR introuvable" }, { status: 404 });
  }
  if (
    booking.trip.userId !== session.id &&
    session.role !== "ADMIN"
  ) {
    return NextResponse.json(
      { error: "Seul le voyageur peut confirmer via ce QR." },
      { status: 403 }
    );
  }
  const phase = otpPhase(booking.status);
  if (!phase) {
    return NextResponse.json(
      { error: "Cette remise a déjà été traitée." },
      { status: 400 }
    );
  }
  if (
    !booking.handoverExpiresAt ||
    booking.handoverExpiresAt < new Date()
  ) {
    return NextResponse.json({ error: "Ce QR a expiré." }, { status: 400 });
  }

  if (phase === "delivery") {
    const captured = await captureEscrowOnDelivery({
      bookingId: booking.id,
      paymentStatus: booking.payment?.status,
    });
    if (!captured.ok && captured.error === "capture_failed") {
      return NextResponse.json(
        {
          error:
            "Livraison enregistrée impossible : échec de la capture/transfert Stripe.",
        },
        { status: 502 }
      );
    }
    if (!captured.ok) {
      return NextResponse.json(
        { error: "Le paiement n'est pas encore autorisé." },
        { status: 400 }
      );
    }
  }

  const nextStatus = phase === "delivery" ? "DELIVERED" : "HANDED_OVER";
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: nextStatus,
        ...(phase === "pickup" ? { handedOverAt: new Date() } : {}),
        handoverToken: null,
        handoverCode: null,
        handoverExpiresAt: null,
      },
    });
    await recordBookingEvent(tx, {
      bookingId: booking.id,
      type: "STATUS",
      status: nextStatus,
      label: statusEventLabel(nextStatus),
      actorId: session.id,
      meta: { via: "qr_scan", phase },
    });
    return result;
  });

  const route = `${bookingLane(booking).fromCity} → ${bookingLane(booking).toCity}`;
  notifyUserBackground({
    userId: booking.senderId,
    type: phase === "delivery" ? "delivered" : "handed_over",
    title: phase === "delivery" ? "Colis livré" : "Colis remis",
    body: `${session.displayName} a scanné le QR · ${route}`,
    href: `/bookings/${booking.id}`,
    eventKey: `booking:${booking.id}:${nextStatus}`,
  });

  return NextResponse.json({ booking: updated, phase });
}
