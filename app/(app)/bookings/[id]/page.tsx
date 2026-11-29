"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BookingChat } from "@/components/booking-chat";
import { BookingTracker } from "@/components/booking-tracker";
import { LiveTripTracker } from "@/components/live-trip-tracker";
import { TrackingTrustCard } from "@/components/tracking-trust-card";
import { buildTrackingTrust } from "@/lib/trip-tracking-trust";
import { DriverNavigatePanel } from "@/components/driver-navigate-panel";
import { HandoverQrPanel } from "@/components/handover-qr";
import { DisputePanel } from "@/components/dispute-panel";
import { formatDate, formatKg } from "@/lib/utils";
import { isIdentityVerificationEnabled } from "@/lib/kyc-policy";
import {
  formatMoney,
  formatMoneyFromCents,
  normalizeCurrency,
  type MoneyCurrency,
} from "@/lib/currency";
import { useI18n } from "@/components/locale-provider";
import { publicListingNotes } from "@/lib/encoded-notes";

type Payment = {
  id: string;
  status: string;
  amountCadCents: number;
  platformFeeCents: number;
  travelerPayoutCents: number;
  currency?: string;
};

type PaymentQuote = {
  amountCents: number;
  currency: string;
  sourceCurrency?: string;
  sourceMajor?: number;
  payerMajor?: number;
};

type Booking = {
  id: string;
  status: string;
  senderId: string;
  proposedBy?: string;
  goodsCertified: boolean;
  customsAcknowledged: boolean;
  paymentExpiresAt?: string | null;
  cancelledReason?: string | null;
  offeredPricePerKg?: number | null;
  isSeat?: boolean;
  seatsCount?: number;
  payment?: Payment | null;
  request: {
    fromCity: string;
    toCity: string;
    weightKg: number;
    description?: string;
    photos: string[];
  } | null;
  trip: {
    id: string;
    userId: string;
    departAt: string;
    fromCity: string;
    toCity: string;
    pricePerKgCad?: number;
    currency?: string;
    priceNegotiable?: boolean;
    user: {
      id: string;
      displayName: string;
      kycStatus?: string;
      stripeConnectChargesEnabled?: boolean;
      stripeConnectPayoutsEnabled?: boolean;
    };
  };
  sender: { id: string; displayName: string; preferredCurrency?: string };
  reviews: { fromUserId: string }[];
};

function formatCents(cents: number, currency = "CAD") {
  return formatMoneyFromCents(cents, currency, "fr-CA");
}

export default function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { t, locale, bookingStatus, paymentStatus } = useI18n();
  const [id, setId] = useState("");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [paymentQuote, setPaymentQuote] = useState<PaymentQuote | null>(null);
  const [meId, setMeId] = useState("");
  const [goodsCertified, setGoodsCertified] = useState(false);
  const [customsAcknowledged, setCustomsAcknowledged] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [stripeConfigured, setStripeConfigured] = useState(true);
  const [offerPrice, setOfferPrice] = useState("");
  const [paymentReturn, setPaymentReturn] = useState<
    "success" | "cancel" | null
  >(null);

  useEffect(() => {
    void params.then((p) => setId(p.id));
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search).get("payment");
      if (q === "success" || q === "cancel") setPaymentReturn(q);
    }
  }, [params]);

  async function load() {
    if (!id) return;
    const [bRes, meRes] = await Promise.all([
      fetch(`/api/bookings/${id}`),
      fetch("/api/auth/me"),
    ]);
    const bData = await bRes.json();
    const meData = await meRes.json();
    if (bRes.ok) {
      setBooking(bData.booking);
      setPaymentQuote(bData.paymentQuote ?? null);
      setStripeConfigured(bData.stripeConfigured !== false);
      if (
        paymentReturn === "success" &&
        bData.booking?.status === "ACCEPTED"
      ) {
        setMessage("Paiement confirmé — fonds sécurisés jusqu'à la livraison.");
        setPaymentReturn(null);
      }
    }
    if (meRes.ok) setMeId(meData.user?.id ?? "");
  }

  useEffect(() => {
    void load();
    const interval = setInterval(() => void load(), 8000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (paymentReturn === "success") {
      setMessage(
        "Paiement envoyé — confirmation en cours (quelques secondes)."
      );
      void load();
    } else if (paymentReturn === "cancel") {
      setError("Paiement annulé. Vous pouvez réessayer quand vous voulez.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentReturn, id]);

  async function patchStatus(status: string) {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status,
        ...(status === "ACCEPTED"
          ? { goodsCertified, customsAcknowledged }
          : {}),
      }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      if (data.code === "KYC_REQUIRED" || data.code === "CONNECT_REQUIRED") {
        setError(
          `${data.error ?? "Configuration requise."} → Profil`
        );
      } else {
        setError(data.error ?? "Erreur");
      }
      return;
    }
    await load();
    router.refresh();
  }

  async function submitOffer() {
    const value = Number(offerPrice);
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("offer_price_invalid"));
      return;
    }
    setLoading(true);
    setError("");
    const res = await fetch(`/api/bookings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offeredPricePerKg: value }),
    });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      setError(data.error ?? "Erreur");
      return;
    }
    setMessage(t("update_offer"));
    setOfferPrice("");
    await load();
  }

  async function startCheckout() {
    setLoading(true);
    setError("");
    setMessage("");
    const res = await fetch(`/api/payments/${id}/checkout`, { method: "POST" });
    const data = await res.json();
    setLoading(false);
    if (!res.ok) {
      if (data.alreadyPaid) {
        setMessage("Paiement déjà sécurisé.");
        await load();
        return;
      }
      setError(data.error ?? "Paiement impossible");
      return;
    }
    window.location.href = data.checkoutUrl;
  }

  async function submitReview() {
    if (!booking) return;
    const toUserId =
      meId === booking.senderId ? booking.trip.user.id : booking.sender.id;
    const res = await fetch(`/api/bookings/${id}/reviews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, comment, toUserId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Erreur notation");
      return;
    }
    await load();
  }

  if (!booking) {
    return <p className="text-sm text-[var(--muted)]">{t("loading")}</p>;
  }

  const isTraveler = meId === booking.trip.userId;
  const isSender = meId === booking.senderId;
  const proposedByTraveler = booking.proposedBy === "TRAVELER";
  const canDecideProposal =
    booking.status === "PROPOSED" &&
    (proposedByTraveler ? isSender : isTraveler);
  const alreadyReviewed = booking.reviews.some((r) => r.fromUserId === meId);
  const payment = booking.payment;
  const paymentAuthorized =
    payment?.status === "AUTHORIZED" || payment?.status === "CAPTURED";
  const paymentFailed = payment?.status === "FAILED";
  const awaitingConfirm =
    paymentReturn === "success" && booking.status === "AWAITING_PAYMENT";
  const paymentExpired =
    booking.status === "AWAITING_PAYMENT" &&
    !!booking.paymentExpiresAt &&
    new Date(booking.paymentExpiresAt).getTime() <= Date.now();
  const paymentRemainingMs =
    booking.paymentExpiresAt && booking.status === "AWAITING_PAYMENT"
      ? Math.max(0, new Date(booking.paymentExpiresAt).getTime() - Date.now())
      : null;
  const paymentRemainingLabel =
    paymentRemainingMs != null
      ? `${Math.floor(paymentRemainingMs / (60 * 60 * 1000))}h ${Math.floor(
          (paymentRemainingMs % (60 * 60 * 1000)) / (60 * 1000)
        )}m`
      : null;
  const cancelledReasonMessage =
    booking.status === "CANCELLED" && booking.cancelledReason
      ? booking.cancelledReason === "PAYMENT_TIMEOUT"
        ? "Délai de paiement de 24h dépassé. Vous pouvez postuler à nouveau si la demande est encore ouverte."
        : booking.cancelledReason === "SUPERSEDED_BY_PAYMENT"
          ? "Une autre offre a été payée en premier sur cette demande."
          : booking.cancelledReason === "ADMIN_CHARTER"
            ? "Offre annulée par l'administration (charte)."
            : "Cette offre a été annulée."
      : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardTitle>
            {booking.trip.fromCity} → {booking.trip.toCity}
          </CardTitle>
          <CardDescription>
            {booking.request &&
            (booking.request.fromCity !== booking.trip.fromCity ||
              booking.request.toCity !== booking.trip.toCity)
              ? `${t("select_request")}: ${booking.request.fromCity} → ${booking.request.toCity} · `
              : ""}
            {formatKg(booking.request?.weightKg ?? booking.seatsCount ?? 1)} · {t("departure_date")}{" "}
            {formatDate(booking.trip.departAt)}
          </CardDescription>
          <div className="mt-3 flex flex-wrap gap-2">
            <Badge>{bookingStatus(booking.status)}</Badge>
            {payment && (
              <Badge className="bg-[var(--accent-soft)] text-[var(--foreground)]">
                {paymentStatus(payment.status)}
              </Badge>
            )}
            {isIdentityVerificationEnabled() &&
              booking.trip.user.kycStatus === "VERIFIED" && (
              <Badge className="bg-[var(--accent-soft)] text-[var(--foreground)]">
                {t("traveler_verified")}
              </Badge>
            )}
          </div>
          {publicListingNotes(booking.request?.description).notes ? (
          <p className="mt-4 text-sm">
            {publicListingNotes(booking.request?.description).notes}
          </p>
          ) : null}
          <p className="mt-3 text-sm text-[var(--muted)]">
            {t("sender")} : {booking.sender.displayName}
            <br />
            {t("traveler")} : {booking.trip.user.displayName}
          </p>
          <div className="mt-3 space-y-1 text-sm">
            <p>
              {t("listed_trip_price")}:{" "}
              <strong>
                {formatMoney(
                  booking.trip.pricePerKgCad ?? 0,
                  (normalizeCurrency(booking.trip.currency) ??
                    "CAD") as MoneyCurrency
                )}
                /kg
              </strong>
              {booking.trip.priceNegotiable
                ? ` · ${t("price_negotiable")}`
                : ` · ${t("price_fixed")}`}
            </p>
            {booking.offeredPricePerKg != null && (
              <p className="text-[var(--foreground)]">
                {t("current_offer")}:{" "}
                <strong>
                  {formatMoney(
                    booking.offeredPricePerKg,
                    (normalizeCurrency(booking.trip.currency) ??
                      "CAD") as MoneyCurrency
                  )}
                  /kg
                </strong>
              </p>
            )}
          </div>
          {message && (
            <p className="mt-3 text-sm text-[var(--foreground)]">{message}</p>
          )}
          {error && (
            <p className="mt-3 text-sm text-red-700">
              {error}{" "}
              {(error.includes("Profil") ||
                error.includes("identité") ||
                error.includes("gains")) && (
                <Link href="/profile" className="underline">
                  Ouvrir le profil
                </Link>
              )}
            </p>
          )}

          {booking.trip.priceNegotiable &&
            isSender &&
            ["PROPOSED", "AWAITING_PAYMENT"].includes(booking.status) && (
              <div className="mt-4 space-y-3 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)]/25 p-4">
                <p className="text-sm font-medium">{t("your_offer_per_kg")}</p>
                <p className="text-xs text-[var(--muted)]">{t("offer_price_hint")}</p>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[8rem] flex-1 space-y-1">
                    <Label htmlFor="offer-kg">{t("your_offer_per_kg")}</Label>
                    <Input
                      id="offer-kg"
                      type="number"
                      step="0.5"
                      min="1"
                      value={offerPrice}
                      onChange={(e) => setOfferPrice(e.target.value)}
                      placeholder={String(
                        booking.offeredPricePerKg ??
                          booking.trip.pricePerKgCad ??
                          ""
                      )}
                    />
                  </div>
                  <Button
                    disabled={loading || !offerPrice}
                    onClick={() => void submitOffer()}
                  >
                    {loading ? t("loading") : t("update_offer")}
                  </Button>
                </div>
              </div>
            )}

          {booking.status === "PROPOSED" &&
            isTraveler &&
            proposedByTraveler && (
              <p className="mt-4 text-sm text-[var(--muted)]">
                {t("application_pending_traveler")}
              </p>
            )}

          {canDecideProposal && proposedByTraveler && isSender && (
            <div className="mt-4 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <p className="text-sm text-[var(--muted)]">
                {t("accept_application_hint")}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={loading}
                  onClick={() => patchStatus("ACCEPTED")}
                >
                  {t("accept_application")}
                </Button>
                <Button
                  variant="danger"
                  disabled={loading}
                  onClick={() => patchStatus("REFUSED")}
                >
                  {t("refuse")}
                </Button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                {t("liability_compact")}{" "}
                <Link href="/responsibility" className="underline">
                  {t("liability_learn_more")}
                </Link>
              </p>
            </div>
          )}

          {canDecideProposal && !proposedByTraveler && isTraveler && (
            <div className="mt-4 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4">
              <p className="text-sm text-[var(--muted)]">{t("accept_hint")}</p>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={goodsCertified}
                  onChange={(e) => setGoodsCertified(e.target.checked)}
                  className="mt-1"
                />
                {t("goods_cert")}
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={customsAcknowledged}
                  onChange={(e) => setCustomsAcknowledged(e.target.checked)}
                  className="mt-1"
                />
                {t("customs_ack")}
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={loading || !goodsCertified || !customsAcknowledged}
                  onClick={() => patchStatus("ACCEPTED")}
                >
                  {t("accept_ask_payment")}
                </Button>
                <Button
                  variant="danger"
                  disabled={loading}
                  onClick={() => patchStatus("REFUSED")}
                >
                  {t("refuse")}
                </Button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                {t("kyc_connect_hint")}{" "}
                <Link href="/profile" className="underline">
                  {t("nav_profile")}
                </Link>
              </p>
              <p className="text-xs text-[var(--muted)]">
                {t("liability_compact")}{" "}
                <Link href="/responsibility" className="underline">
                  {t("liability_learn_more")}
                </Link>
              </p>
            </div>
          )}

          {booking.status === "AWAITING_PAYMENT" && isSender && (
            <div className="mt-4 space-y-4 rounded-xl border border-[var(--accent)]/25 bg-[var(--accent-soft)]/35 p-5">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold">
                {t("pay_secure")}
              </h3>
              {booking.paymentExpiresAt && (
                <p className="text-sm text-[var(--muted)]">
                  {paymentExpired
                    ? "Délai de paiement expiré."
                    : `Paiement avant le ${formatDate(booking.paymentExpiresAt)} (reste ${paymentRemainingLabel}).`}
                </p>
              )}
              {awaitingConfirm && (
                <p className="text-sm text-[var(--foreground)]">
                  {t("payment_confirming")}
                </p>
              )}
              {paymentFailed && (
                <p className="text-sm text-red-700">
                  {t("payment_failed_hint")}
                </p>
              )}
              {!paymentAuthorized && (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-4 text-center">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                    {t("amount_to_pay")}
                  </p>
                  <p className="mt-2 text-3xl font-bold tracking-tight text-[var(--foreground)]">
                    {formatCents(
                      paymentQuote?.amountCents ??
                        payment?.amountCadCents ??
                        0,
                      paymentQuote?.currency ?? payment?.currency ?? "CAD"
                    )}
                  </p>
                  {paymentQuote?.sourceCurrency &&
                    paymentQuote.sourceCurrency !==
                      (paymentQuote.currency || "").toUpperCase() &&
                    paymentQuote.sourceMajor != null && (
                      <p className="mt-2 text-xs text-[var(--muted)]">
                        Converti depuis{" "}
                        {formatMoney(
                          paymentQuote.sourceMajor,
                          (normalizeCurrency(paymentQuote.sourceCurrency) ??
                            "CAD") as MoneyCurrency
                        )}{" "}
                        → devise de votre compte (
                        {(paymentQuote.currency || "CAD").toUpperCase()})
                      </p>
                    )}
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    {t("funds_held_until")}
                  </p>
                </div>
              )}
              {!awaitingConfirm && !paymentAuthorized && !paymentExpired && (
                <Button
                  className="w-full"
                  size="lg"
                  disabled={loading}
                  onClick={startCheckout}
                >
                  {loading
                    ? t("loading")
                    : paymentFailed
                      ? t("retry_payment")
                      : t("pay_stripe")}
                </Button>
              )}
              {!stripeConfigured && (
                <p className="text-xs text-[var(--muted)]">
                  {t("stripe_demo")}
                </p>
              )}
            </div>
          )}

          {booking.status === "AWAITING_PAYMENT" && isTraveler && (
            <p className="mt-4 text-sm text-[var(--muted)]">
              {t("awaiting_sender_payment")}
              {booking.paymentExpiresAt && !paymentExpired
                ? ` · Avant le ${formatDate(booking.paymentExpiresAt)} (reste ${paymentRemainingLabel})`
                : paymentExpired
                  ? " · Délai expiré"
                  : ""}
            </p>
          )}

          {cancelledReasonMessage && (
            <p className="mt-4 text-sm text-red-700">{cancelledReasonMessage}</p>
          )}

          {["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(booking.status) &&
            (isSender || isTraveler) && (
              <div className="mt-4 space-y-3 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)]/25 p-4">
                {isTraveler ? (
                  <DriverNavigatePanel
                    key={booking.status}
                    bookingId={id}
                    enabled
                    loading={loading}
                    onConfirm={(status) => patchStatus(status)}
                  />
                ) : null}
                {booking.status === "ACCEPTED" && !isTraveler ? (
                  <>
                    <p className="text-sm font-medium">{t("next_pickup_title")}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {t("next_pickup_hint_sender")}
                    </p>
                    <Button
                      className="w-full"
                      disabled={loading}
                      onClick={() => patchStatus("HANDED_OVER")}
                    >
                      {t("handover_manual")}
                    </Button>
                  </>
                ) : null}
                {booking.status === "ACCEPTED" ||
                booking.status === "IN_TRANSIT" ? (
                  <HandoverQrPanel
                    bookingId={id}
                    onConfirmed={() => void load()}
                  />
                ) : null}
                {!isTraveler && booking.status === "IN_TRANSIT" ? (
                  <Button
                    className="w-full"
                    disabled={loading}
                    onClick={() => patchStatus("DELIVERED")}
                  >
                    {t("mark_delivered")}
                  </Button>
                ) : null}
                <Button
                  variant="outline"
                  className="w-full"
                  disabled={loading}
                  onClick={() => patchStatus("CANCELLED")}
                >
                  {t("cancel")}
                </Button>
              </div>
            )}

          {booking.status === "DELIVERED" && !alreadyReviewed && (
            <div className="mt-4 space-y-3 border-t border-[var(--border)] pt-4">
              <h3 className="font-medium">{t("leave_review")}</h3>
              <div className="space-y-2">
                <Label>{t("rating")}</Label>
                <Input
                  type="number"
                  min={1}
                  max={5}
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                />
              </div>
              <Textarea
                placeholder={t("comment")}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />
              <Button onClick={submitReview}>{t("send_review")}</Button>
            </div>
          )}
          {alreadyReviewed && (
            <p className="mt-4 text-sm text-[var(--foreground)]">
              {t("review_thanks")}
            </p>
          )}
        </Card>
        <Link href="/bookings" className="text-sm text-[var(--muted)] underline">
          {t("back_bookings")}
        </Link>
        {(isSender || isTraveler) &&
          [
            "ACCEPTED",
            "HANDED_OVER",
            "IN_TRANSIT",
            "DELIVERED",
            "CANCELLED",
          ].includes(booking.status) && (
            <DisputePanel
              bookingId={id}
              canOpen={!["REFUSED", "PROPOSED", "AWAITING_PAYMENT"].includes(
                booking.status
              )}
            />
          )}
        {["ACCEPTED", "HANDED_OVER", "IN_TRANSIT", "DELIVERED"].includes(
          booking.status
        ) ? (
          <LiveTripTracker tripId={booking.trip.id} />
        ) : (
          <TrackingTrustCard
            locale={locale}
            trust={buildTrackingTrust({
              kind: booking.isSeat ? "course" : "colis",
              status: "AWAITING_DEPARTURE",
              bookingStatus: booking.status,
              driverName: booking.trip.user.displayName,
              lastLat: null,
              lastLng: null,
              lastFixAt: null,
              lastFixStale: false,
              remainingKm: null,
              remainingMin: null,
              etaAt: null,
              delayMin: 0,
              plannedDepartAt: booking.trip.departAt,
              plannedArriveAt: null,
              startedAt: null,
              endedAt: null,
            })}
          />
        )}
        <BookingTracker bookingId={id} />
      </div>

      <BookingChat
        bookingId={id}
        meId={meId}
        closed={["CANCELLED", "REFUSED"].includes(booking.status)}
        onBookingChanged={() => void load()}
      />
    </div>
  );
}
