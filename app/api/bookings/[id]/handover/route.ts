import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { captureEscrowOnDelivery } from "@/lib/complete-delivery";
import {
  generateHandoverCode,
  generateHandoverToken,
  handoverCodesMatch,
  handoverConfirmUrl,
  handoverExpiry,
  otpPhase,
} from "@/lib/handover";
import { notifyUserBackground } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { recordBookingEvent, statusEventLabel } from "@/lib/tracking";
import { bookingLane } from "@/lib/booking-lane";

type Params = { params: Promise<{ id: string }> };

async function loadPartyBooking(id: string, userId: string, isAdmin: boolean) {
  const booking = await prisma.booking.findUnique({
    where: { id },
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
      request: { select: { fromCity: true, toCity: true } },
      sender: { select: { displayName: true } },
      payment: { select: { status: true } },
    },
  });
  if (!booking) return null;
  const ok =
    isAdmin ||
    booking.senderId === userId ||
    booking.trip.userId === userId;
  return ok ? booking : null;
}

export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { id } = await params;
  const booking = await loadPartyBooking(
    id,
    session.id,
    session.role === "ADMIN"
  );
  if (!booking) {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }

  const isSender = booking.senderId === session.id;
  const isTraveler = booking.trip.userId === session.id;
  const phase = otpPhase(booking.status);
  const handoverExpiresAt = booking.handoverExpiresAt;
  const active =
    Boolean(phase) &&
    Boolean(booking.handoverToken) &&
    handoverExpiresAt != null &&
    handoverExpiresAt > new Date();

  let qrDataUrl: string | null = null;
  let confirmUrl: string | null = null;
  if (active && booking.handoverToken) {
    confirmUrl = handoverConfirmUrl(booking.handoverToken);
    qrDataUrl = await QRCode.toDataURL(confirmUrl, {
      width: 280,
      margin: 1,
      errorCorrectionLevel: "M",
    });
  }

  return NextResponse.json({
    status: booking.status,
    phase,
    isSender,
    isTraveler,
    canGenerate: Boolean(phase) && (isSender || isTraveler),
    canConfirmCode:
      Boolean(phase) && (isTraveler || session.role === "ADMIN"),
    handedOverAt: booking.handedOverAt,
    code: active ? booking.handoverCode : null,
    expiresAt: active ? booking.handoverExpiresAt : null,
    confirmUrl,
    qrDataUrl,
  });
}

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = z
      .object({
        action: z.enum(["generate", "confirm_code"]).default("generate"),
        code: z.string().min(4).max(12).optional(),
      })
      .parse(await request.json().catch(() => ({ action: "generate" })));

    const booking = await loadPartyBooking(
      id,
      session.id,
      session.role === "ADMIN"
    );
    if (!booking) {
      return NextResponse.json({ error: "Interdit" }, { status: 403 });
    }

    const isSender = booking.senderId === session.id;
    const isTraveler = booking.trip.userId === session.id;

    const phase = otpPhase(booking.status);

    if (body.action === "generate") {
      if (!phase) {
        return NextResponse.json(
          {
            error:
              "Le code est disponible à la remise (après paiement) ou à la livraison (colis en transit).",
          },
          { status: 400 }
        );
      }
      if (!isSender && !isTraveler && session.role !== "ADMIN") {
        return NextResponse.json({ error: "Interdit" }, { status: 403 });
      }

      const token = generateHandoverToken();
      const code = generateHandoverCode(6);
      const expiresAt = handoverExpiry(48);
      const updated = await prisma.booking.update({
        where: { id },
        data: {
          handoverToken: token,
          handoverCode: code,
          handoverExpiresAt: expiresAt,
        },
      });

      await recordBookingEvent(prisma, {
        bookingId: id,
        type: phase === "delivery" ? "DELIVERY_OTP" : "HANDOVER_QR",
        label:
          phase === "delivery"
            ? "Code de livraison généré"
            : "QR de remise généré",
        actorId: session.id,
        meta: { expiresAt: expiresAt.toISOString(), phase },
      });

      const confirmUrl = handoverConfirmUrl(token);
      const qrDataUrl = await QRCode.toDataURL(confirmUrl, {
        width: 280,
        margin: 1,
        errorCorrectionLevel: "M",
      });

      const otherId = isSender ? booking.trip.userId : booking.senderId;
      const route = `${bookingLane(booking).fromCity} → ${bookingLane(booking).toCity}`;
      notifyUserBackground({
        userId: otherId,
        type: phase === "delivery" ? "delivery_otp" : "handover_qr",
        title:
          phase === "delivery" ? "Code de livraison prêt" : "QR de remise prêt",
        body: `${session.displayName} · ${route}`,
        href: `/bookings/${id}`,
        eventKey: `booking:${id}:${phase === "delivery" ? "DELIVERY_OTP" : "HANDOVER_QR"}`,
      });

      return NextResponse.json({
        phase,
        code: updated.handoverCode,
        expiresAt: updated.handoverExpiresAt,
        confirmUrl,
        qrDataUrl,
      });
    }

    if (!phase) {
      return NextResponse.json(
        { error: "Cette réservation n'attend plus un code." },
        { status: 400 }
      );
    }
    if (!isTraveler && session.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            phase === "delivery"
              ? "Seul le transporteur confirme la livraison via le code."
              : "Seul le voyageur confirme la remise via le code.",
        },
        { status: 403 }
      );
    }
    if (
      !booking.handoverCode ||
      !booking.handoverExpiresAt ||
      booking.handoverExpiresAt < new Date() ||
      !handoverCodesMatch(booking.handoverCode, body.code ?? "")
    ) {
      return NextResponse.json(
        { error: "Code invalide ou expiré." },
        { status: 400 }
      );
    }

    if (phase === "delivery") {
      const captured = await captureEscrowOnDelivery({
        bookingId: id,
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
        where: { id },
        data: {
          status: nextStatus,
          ...(phase === "pickup" ? { handedOverAt: new Date() } : {}),
          handoverToken: null,
          handoverCode: null,
          handoverExpiresAt: null,
        },
      });
      await recordBookingEvent(tx, {
        bookingId: id,
        type: "STATUS",
        status: nextStatus,
        label: statusEventLabel(nextStatus),
        actorId: session.id,
        meta: { via: "otp", phase },
      });
      return result;
    });

    const route = `${bookingLane(booking).fromCity} → ${bookingLane(booking).toCity}`;
    notifyUserBackground({
      userId: booking.senderId,
      type: phase === "delivery" ? "delivered" : "handed_over",
      title: phase === "delivery" ? "Colis livré" : "Colis remis",
      body:
        phase === "delivery"
          ? `${session.displayName} a confirmé la livraison par code · ${route}`
          : `${session.displayName} a confirmé la remise · ${route}`,
      href: `/bookings/${id}`,
      eventKey: `booking:${id}:${nextStatus}`,
    });

    return NextResponse.json({ booking: updated, phase });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message },
        { status: 400 }
      );
    }
    console.error(error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
