import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Text,
  View,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import { Chip, ChipRow } from "@/components/chip";
import { LinkedText } from "@/components/linked-text";
import { DisputePanel } from "@/components/dispute-panel";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatMoneyFromCents } from "@/lib/format";
import { bookingStatusLabel, useI18n } from "@/lib/i18n";
import { useKeyboardLift } from "@/lib/use-keyboard-lift";
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  Muted,
  Screen,
  Title,
} from "@/components/ui";
import {
  formatFareAmount,
  looksLikeFareOffer,
  parseFareOffer,
} from "@/lib/fare-offer";
import { publicListingNotes } from "@/lib/encoded-notes";
import { DriverNavigatePanel } from "@/components/driver-navigate-panel";
import { TrackingTrustCard } from "@/components/tracking-trust-card";
import { colors } from "@/lib/theme";
import {
  buildTrackingTrust,
  type TrackingTrust,
} from "@/lib/trip-tracking-trust";

type Message = {
  id: string;
  body: string | null;
  createdAt: string;
  senderId: string;
  readAt?: string | null;
  sender?: { displayName: string };
};

type BookingPeer = {
  id?: string;
  displayName?: string | null;
  online?: boolean;
};

type BookingPayload = {
  booking: {
    id: string;
    status: string;
    senderId: string;
    proposedBy?: string;
    paymentExpiresAt?: string | null;
    cancelledReason?: string | null;
    isSeat?: boolean;
    seatsCount?: number;
    request: {
      fromCity: string;
      toCity: string;
      weightKg: number;
      description?: string;
    } | null;
    trip: {
      id?: string;
      userId: string;
      departAt: string;
      user: { id: string; displayName: string };
      currency?: string;
      pricePerKgCad?: number;
    };
    sender: { id: string; displayName: string };
    payment?: {
      status: string;
      amountCadCents: number;
      currency?: string;
    } | null;
    reviews?: { fromUserId: string }[];
  };
  paymentQuote?: {
    amountCents: number;
    currency: string;
  } | null;
};

type Tracking = {
  status?: string;
  statusLabel?: string;
  steps?: string[];
  stepLabels?: string[];
  stepIndex?: number;
  events?: { id: string; label: string; createdAt: string }[];
};

type Handover = {
  canGenerate?: boolean;
  canConfirmCode?: boolean;
  code?: string | null;
  qrDataUrl?: string | null;
  expiresAt?: string | null;
};

function remainingLabel(expiresAt: string | null | undefined) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "Expiré";
  const h = Math.floor(ms / (60 * 60 * 1000));
  const m = Math.floor((ms % (60 * 60 * 1000)) / (60 * 1000));
  return `${h}h ${m}m restantes`;
}

export default function BookingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const keyboardLift = useKeyboardLift();
  const [data, setData] = useState<BookingPayload | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [peer, setPeer] = useState<BookingPeer | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const typingOnRef = useRef(false);
  const typingPingAt = useRef(0);
  const typingIdle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [liveTrust, setLiveTrust] = useState<TrackingTrust | null>(null);
  const [handover, setHandover] = useState<Handover | null>(null);
  const [draft, setDraft] = useState("");
  const [handoverCode, setHandoverCode] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [meRole, setMeRole] = useState<"traveler" | "sender" | "">("");
  const [chatStatus, setChatStatus] = useState("");
  const [fareCurrency, setFareCurrency] = useState("CAD");
  const [showFareForm, setShowFareForm] = useState(false);
  const [fareAmount, setFareAmount] = useState("");

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!id) return;
    if (!opts?.silent) setLoading(true);
    setError("");
    try {
      const [bookingData, msgData, trackingData, handoverData] = await Promise.all([
        api<BookingPayload>(`/api/bookings/${id}`),
        api<{
          messages: Message[];
          peerTyping?: boolean;
          peer?: BookingPeer | null;
          meRole?: string;
          bookingStatus?: string;
          currency?: string;
        }>(`/api/bookings/${id}/messages`),
        api<Tracking>(`/api/bookings/${id}/tracking`).catch(() => null),
        api<Handover>(`/api/bookings/${id}/handover`).catch(() => null),
      ]);
      setData(bookingData);
      setMessages(msgData.messages ?? []);
      setPeer(msgData.peer ?? null);
      setPeerTyping(msgData.peerTyping === true);
      if (msgData.meRole === "traveler" || msgData.meRole === "sender") {
        setMeRole(msgData.meRole);
      }
      if (typeof msgData.bookingStatus === "string") {
        setChatStatus(msgData.bookingStatus);
      }
      if (msgData.currency) setFareCurrency(msgData.currency);
      setTracking(trackingData);
      setHandover(handoverData);
      const tripId = bookingData.booking.trip.id;
      const liveOk = [
        "ACCEPTED",
        "HANDED_OVER",
        "IN_TRANSIT",
        "DELIVERED",
      ].includes(bookingData.booking.status);
      if (tripId && liveOk) {
        const live = await api<{ trust?: TrackingTrust }>(
          `/api/trips/${tripId}/tracking`
        ).catch(() => null);
        setLiveTrust(live?.trust ?? null);
      } else {
        setLiveTrust(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load({ silent: true }), 4000);
    return () => clearInterval(timer);
  }, [load]);

  function notifyTyping(active: boolean) {
    if (!id) return;
    if (!active) {
      if (typingIdle.current) {
        clearTimeout(typingIdle.current);
        typingIdle.current = null;
      }
      if (typingOnRef.current) {
        typingOnRef.current = false;
        void api(`/api/bookings/${id}/typing`, {
          method: "POST",
          body: JSON.stringify({ typing: false }),
        }).catch(() => {});
      }
      return;
    }
    const now = Date.now();
    if (!typingOnRef.current || now - typingPingAt.current > 2000) {
      typingOnRef.current = true;
      typingPingAt.current = now;
      void api(`/api/bookings/${id}/typing`, {
        method: "POST",
        body: JSON.stringify({ typing: true }),
      }).catch(() => {});
    }
    if (typingIdle.current) clearTimeout(typingIdle.current);
    typingIdle.current = setTimeout(() => notifyTyping(false), 4000);
  }

  useEffect(() => {
    return () => {
      if (typingIdle.current) clearTimeout(typingIdle.current);
      if (!id || !typingOnRef.current) return;
      typingOnRef.current = false;
      void api(`/api/bookings/${id}/typing`, {
        method: "POST",
        body: JSON.stringify({ typing: false }),
      }).catch(() => {});
    };
  }, [id]);

  async function sendFareOffer() {
    if (!id) return;
    const amount = Number(String(fareAmount).replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("fare_offer_need_amount"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${id}/fare-offer`, {
        method: "POST",
        body: JSON.stringify({ amount }),
      });
      setFareAmount("");
      setShowFareForm(false);
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("fare_offer_need_amount"));
    } finally {
      setBusy(false);
    }
  }

  async function acceptFareOffer() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ status?: string }>(
        `/api/bookings/${id}/fare-offer/accept`,
        { method: "POST" }
      );
      if (result.status === "AWAITING_PAYMENT" && isSender) {
        const pay = await api<{ checkoutUrl?: string }>(
          `/api/payments/${id}/checkout`,
          { method: "POST" }
        );
        if (pay.checkoutUrl) {
          await WebBrowser.openBrowserAsync(pay.checkoutUrl);
        }
      }
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage() {
    if (!id || !draft.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: draft.trim() }),
      });
      setDraft("");
      notifyTyping(false);
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Envoi impossible");
    } finally {
      setBusy(false);
    }
  }

  async function patchStatus(status: string) {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          goodsCertified: true,
          customsAcknowledged: true,
        }),
      });
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action impossible");
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ checkoutUrl: string }>(
        `/api/payments/${id}/checkout`,
        { method: "POST" }
      );
      if (result.checkoutUrl) {
        await WebBrowser.openBrowserAsync(result.checkoutUrl);
      }
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Paiement impossible");
    } finally {
      setBusy(false);
    }
  }

  async function generateHandover() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api<Handover>(`/api/bookings/${id}/handover`, {
        method: "POST",
        body: JSON.stringify({ action: "generate" }),
      });
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmHandoverCode() {
    if (!id || !handoverCode.trim()) return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${id}/handover`, {
        method: "POST",
        body: JSON.stringify({
          action: "confirm_code",
          code: handoverCode.trim(),
        }),
      });
      setHandoverCode("");
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
    }
  }

  async function submitReview() {
    if (!id || !data) return;
    const toUserId =
      user?.id === data.booking.senderId
        ? data.booking.trip.user.id
        : data.booking.sender.id;
    setBusy(true);
    setError("");
    try {
      await api(`/api/bookings/${id}/reviews`, {
        method: "POST",
        body: JSON.stringify({
          rating,
          comment: comment.trim() || undefined,
          toUserId,
        }),
      });
      setComment("");
      await load({ silent: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("retry"));
    } finally {
      setBusy(false);
    }
  }

  if (loading || !data) {
    return (
      <Screen>
        {loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : (
          <ErrorText>{error || "Réservation introuvable"}</ErrorText>
        )}
      </Screen>
    );
  }

  const booking = data.booking;
  const isSender = user?.id === booking.senderId;
  const isTraveler = user?.id === booking.trip.userId;
  const proposedByTraveler = booking.proposedBy === "TRAVELER";
  const canDecide =
    booking.status === "PROPOSED" &&
    (proposedByTraveler ? isSender : isTraveler);
  const alreadyReviewed = (booking.reviews ?? []).some(
    (r) => r.fromUserId === user?.id
  );
  const amountLabel = data.paymentQuote
    ? formatMoneyFromCents(
        data.paymentQuote.amountCents,
        data.paymentQuote.currency
      )
    : booking.payment
      ? formatMoneyFromCents(
          booking.payment.amountCadCents,
          booking.payment.currency || "CAD"
        )
      : null;
  const paymentExpired =
    booking.status === "AWAITING_PAYMENT" &&
    !!booking.paymentExpiresAt &&
    new Date(booking.paymentExpiresAt).getTime() <= Date.now();
  const deadlineLabel = remainingLabel(booking.paymentExpiresAt);
  const cancelledMsg =
    booking.status === "CANCELLED" && booking.cancelledReason
      ? booking.cancelledReason === "PAYMENT_TIMEOUT"
        ? "Délai de paiement de 24h dépassé."
        : booking.cancelledReason === "SUPERSEDED_BY_PAYMENT"
          ? "Une autre offre a été payée en premier."
          : booking.cancelledReason === "ADMIN_CHARTER"
            ? "Offre annulée par l'admin (charte)."
            : "Offre annulée."
      : null;
  const lifecycle =
    ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(booking.status) &&
    (isSender || isTraveler);
  const canGenerateHandover =
    (booking.status === "ACCEPTED" || booking.status === "IN_TRANSIT") &&
    (isSender || isTraveler);
  const canConfirmHandover =
    (booking.status === "ACCEPTED" || booking.status === "IN_TRANSIT") &&
    isTraveler;

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <View style={{ flex: 1 }}>
        <FlatList
          data={messages}
          keyExtractor={(m) => m.id}
          ListHeaderComponent={
            <View>
              <Title>
                {booking.request?.fromCity} → {booking.request?.toCity}
              </Title>
              <Card>
                <Muted>{booking.request?.weightKg ?? booking.seatsCount ?? 1} {booking.isSeat ? "pl." : "kg"}</Muted>
                <Muted>
                  {booking.sender.displayName} ↔{" "}
                  {booking.trip.user.displayName}
                </Muted>
                <Badge>
                  {bookingStatusLabel(locale, booking.status)}
                </Badge>
                {lifecycle && isTraveler ? (
                  <DriverNavigatePanel
                    key={booking.status}
                    bookingId={booking.id}
                    enabled
                    busy={busy}
                    onConfirm={(status) => patchStatus(status)}
                  />
                ) : null}
                {lifecycle && isSender && !isTraveler ? (
                  <View style={{ marginTop: 12 }}>
                    {booking.status === "ACCEPTED" ? (
                      <>
                        <Text
                          style={{
                            fontWeight: "700",
                            color: colors.foreground,
                            marginBottom: 6,
                          }}
                        >
                          {t("booking_next_pickup_title")}
                        </Text>
                        <Muted>{t("booking_next_pickup_hint_sender")}</Muted>
                        <Button
                          label={t("booking_next_pickup_cta")}
                          onPress={() => patchStatus("HANDED_OVER")}
                          loading={busy}
                        />
                      </>
                    ) : null}
                    {booking.status === "IN_TRANSIT" ? (
                      <Button
                        label={t("booking_next_deliver_cta")}
                        onPress={() => patchStatus("DELIVERED")}
                        loading={busy}
                      />
                    ) : null}
                  </View>
                ) : null}
                {amountLabel ? (
                  <Text
                    style={{
                      marginTop: 10,
                      fontSize: 20,
                      fontWeight: "700",
                      color: colors.foreground,
                    }}
                  >
                    {amountLabel}
                  </Text>
                ) : null}
              </Card>

              {(() => {
                const trust =
                  liveTrust ??
                  buildTrackingTrust({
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
                  });
                return (
                  <Card>
                    <TrackingTrustCard trust={trust} locale={locale} />
                  </Card>
                );
              })()}

              {tracking?.steps?.length ? (
                <Card>
                  <Text
                    style={{
                      fontWeight: "700",
                      color: colors.foreground,
                      marginBottom: 8,
                    }}
                  >
                    {t("booking_tracking")}
                  </Text>
                  {(tracking.stepLabels ?? tracking.steps ?? []).map(
                    (step, i) => (
                    <Muted key={`${step}-${i}`}>
                      {i === tracking.stepIndex ? "● " : "○ "}
                      {tracking.stepLabels
                        ? step
                        : bookingStatusLabel(locale, step)}
                    </Muted>
                    )
                  )}
                  {(tracking.events ?? []).slice(-4).map((event) => (
                    <Muted key={event.id}>{event.label}</Muted>
                  ))}
                </Card>
              ) : null}

              {lifecycle && booking.trip.id ? (
                <Button
                  label="Suivi GPS en direct"
                  variant="outline"
                  onPress={() =>
                    router.push(`/trip/${booking.trip.id}/live`)
                  }
                />
              ) : null}

              {canDecide ? (
                <View style={{ marginBottom: 12 }}>
                  <Button
                    label="Accepter"
                    onPress={() => patchStatus("ACCEPTED")}
                    loading={busy}
                  />
                  <Button
                    label="Refuser"
                    variant="danger"
                    onPress={() => patchStatus("REFUSED")}
                    disabled={busy}
                  />
                </View>
              ) : null}

              {booking.status === "AWAITING_PAYMENT" && isSender ? (
                <View style={{ marginBottom: 12 }}>
                  {deadlineLabel ? (
                    <Muted>
                      {paymentExpired
                        ? "Délai de paiement expiré."
                        : `Paiement sous 24h · ${deadlineLabel}`}
                    </Muted>
                  ) : null}
                  {!paymentExpired ? (
                    <Button
                      label="Payer avec Stripe"
                      onPress={pay}
                      loading={busy}
                    />
                  ) : null}
                  {!paymentExpired ? (
                    <Muted>
                      Le paiement s&apos;ouvre dans le navigateur (séquestre).
                    </Muted>
                  ) : null}
                </View>
              ) : null}

              {cancelledMsg ? (
                <ErrorText>{cancelledMsg}</ErrorText>
              ) : null}

              {(booking.status === "ACCEPTED" ||
                booking.status === "IN_TRANSIT") &&
              (isSender || isTraveler) ? (
                <Card>
                  <Text
                    style={{
                      fontWeight: "700",
                      color: colors.foreground,
                      marginBottom: 8,
                    }}
                  >
                    {booking.status === "IN_TRANSIT"
                      ? "Code de livraison"
                      : t("booking_handover")}
                  </Text>
                  {handover?.qrDataUrl ? (
                    <Image
                      source={{ uri: handover.qrDataUrl }}
                      style={{
                        width: 220,
                        height: 220,
                        alignSelf: "center",
                        marginBottom: 8,
                      }}
                    />
                  ) : null}
                  {handover?.code ? (
                    <Text
                      style={{
                        textAlign: "center",
                        fontSize: 22,
                        fontWeight: "800",
                        letterSpacing: 3,
                        color: colors.foreground,
                        marginBottom: 8,
                      }}
                    >
                      {handover.code}
                    </Text>
                  ) : null}
                  {canGenerateHandover ? (
                    <Button
                      label={t("booking_generate_qr")}
                      variant="outline"
                      onPress={() => void generateHandover()}
                      loading={busy}
                    />
                  ) : null}
                  {canConfirmHandover ? (
                    <>
                      <Field
                        label={t("booking_handover_code")}
                        value={handoverCode}
                        onChangeText={setHandoverCode}
                        autoCapitalize="characters"
                      />
                      <Button
                        label={t("booking_confirm_code")}
                        onPress={() => void confirmHandoverCode()}
                        loading={busy}
                        disabled={!handoverCode.trim()}
                      />
                    </>
                  ) : null}
                </Card>
              ) : null}

              {booking.status === "DELIVERED" && !alreadyReviewed ? (
                <Card>
                  <Text
                    style={{
                      fontWeight: "700",
                      color: colors.foreground,
                      marginBottom: 8,
                    }}
                  >
                    {t("booking_review")}
                  </Text>
                  <Muted>{t("booking_rating")}</Muted>
                  <ChipRow>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Chip
                        key={n}
                        label={String(n)}
                        selected={rating === n}
                        onPress={() => setRating(n)}
                      />
                    ))}
                  </ChipRow>
                  <Field
                    label={t("booking_comment")}
                    value={comment}
                    onChangeText={setComment}
                    multiline
                  />
                  <Button
                    label={t("booking_send_review")}
                    onPress={() => void submitReview()}
                    loading={busy}
                  />
                </Card>
              ) : null}
              {alreadyReviewed ? (
                <Muted>{t("booking_review_thanks")}</Muted>
              ) : null}

              {(isSender || isTraveler) &&
              !["REFUSED", "PROPOSED", "AWAITING_PAYMENT"].includes(
                booking.status
              ) ? (
                <DisputePanel
                  bookingId={booking.id}
                  canOpen={![
                    "REFUSED",
                    "PROPOSED",
                    "AWAITING_PAYMENT",
                  ].includes(booking.status)}
                />
              ) : null}

              <Text
                style={{
                  fontWeight: "700",
                  color: colors.foreground,
                  marginBottom: 8,
                }}
              >
                Messages
              </Text>
              {peer ? (
                <Muted>
                  {peerTyping
                    ? t("typing")
                    : peer.online
                      ? t("online")
                      : t("offline")}
                </Muted>
              ) : null}
              <ErrorText>{error}</ErrorText>
            </View>
          }
          renderItem={({ item }) => {
            const mine = item.senderId === user?.id;
            const parsed = parseFareOffer(item.body);
            const status = chatStatus || booking.status;
            const fareOpen =
              !status ||
              ["PROPOSED", "AWAITING_PAYMENT"].includes(status);
            const canAccept =
              fareOpen &&
              !mine &&
              !["CANCELLED", "REFUSED"].includes(booking.status);
            return (
              <Card>
                <Muted>
                  {item.sender?.displayName ??
                    (mine ? "Vous" : "Participant")}
                </Muted>
                {parsed.offer || looksLikeFareOffer(item.body) ? (
                  <View style={{ marginTop: 4, gap: 6 }}>
                    <Muted>{t("fare_offer_title")}</Muted>
                    {parsed.offer ? (
                      <Text
                        style={{
                          color: colors.foreground,
                          fontSize: 18,
                          fontWeight: "700",
                        }}
                      >
                        {formatFareAmount(
                          parsed.offer.amount,
                          parsed.offer.currency
                        )}
                      </Text>
                    ) : null}
                    {publicListingNotes(parsed.rest || item.body || "") ? (
                      <Text style={{ color: colors.foreground }}>
                        {publicListingNotes(parsed.rest || item.body || "")}
                      </Text>
                    ) : null}
                    {canAccept ? (
                      <Button
                        label={
                          busy ? t("loading") : t("fare_offer_accept")
                        }
                        onPress={() => void acceptFareOffer()}
                        loading={busy}
                      />
                    ) : null}
                  </View>
                ) : (
                  <LinkedText
                    text={publicListingNotes(item.body || "") || item.body || ""}
                    color={colors.foreground}
                    style={{ marginTop: 4 }}
                  />
                )}
                {mine ? (
                  <Muted>
                    {item.readAt ? t("message_read") : t("message_delivered")}
                  </Muted>
                ) : null}
              </Card>
            );
          }}
          ListEmptyComponent={<Muted>Aucun message.</Muted>}
        />
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingTop: 8,
            paddingBottom: 12 + keyboardLift,
            backgroundColor: colors.background,
          }}
        >
          {["PROPOSED", "AWAITING_PAYMENT"].includes(
            chatStatus || booking.status
          ) ? (
            <View style={{ marginBottom: 8, gap: 6 }}>
              <Button
                label={
                  showFareForm ? t("cancel") : t("fare_offer_send")
                }
                variant="outline"
                onPress={() => setShowFareForm((v) => !v)}
              />
              {showFareForm ? (
                <>
                  <Muted>{t("fare_offer_hint")}</Muted>
                  <Field
                    label={`${t("fare_offer_amount")} (${fareCurrency})`}
                    value={fareAmount}
                    onChangeText={(next) =>
                      setFareAmount(next.replace(/[^0-9.,]/g, ""))
                    }
                    placeholder="45.00"
                    keyboardType="decimal-pad"
                  />
                  <Button
                    label={t("send")}
                    onPress={() => void sendFareOffer()}
                    loading={busy}
                    disabled={!fareAmount.trim()}
                  />
                </>
              ) : null}
            </View>
          ) : null}
          <Field
            label="Nouveau message"
            value={draft}
            onChangeText={(next) => {
              setDraft(next);
              notifyTyping(next.trim().length > 0);
            }}
            placeholder="Écrire…"
          />
          <Button
            label="Envoyer"
            onPress={sendMessage}
            loading={busy}
            disabled={!draft.trim()}
          />
        </View>
      </View>
    </Screen>
  );
}
