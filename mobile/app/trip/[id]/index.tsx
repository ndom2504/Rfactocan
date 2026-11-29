import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, Text, View } from "react-native";
import { api, getToken, mediaUrl } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { formatDate, formatMoney } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import {
  Button,
  Card,
  ErrorText,
  Muted,
  Screen,
  Title,
} from "@/components/ui";
import { colors } from "@/lib/theme";
import { parseCarrierFromNotes } from "@/lib/vehicle-notes";
import { transportModeLabel, transportTypeLabel } from "@/lib/transport";
import { publicListingNotes } from "@/lib/encoded-notes";
import { parseQuoteFromText, publicClientPriceAmount } from "@/lib/quote";
import { mapsPreviewPath, parseRouteFromText } from "@/lib/route-geo";
import { formatDriveDuration } from "@/lib/community";

type Trip = {
  id: string;
  userId: string;
  fromCity: string;
  toCity: string;
  fromCountry: string;
  toCountry: string;
  departAt: string;
  weightKg: number;
  pricePerKgCad: number;
  currency?: string;
  transportMode?: string | null;
  transportType?: string | null;
  acceptedGoods: string;
  notes?: string | null;
  status: string;
  lyftKind?: "course" | "colis" | null;
  seatsOffered?: number | null;
  seatsTaken?: number | null;
  seatsRemaining?: number | null;
  user: { displayName: string };
};

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { t, locale } = useI18n();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [seats, setSeats] = useState(1);
  const [bookingBusy, setBookingBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await api<{ trip: Trip }>(`/api/trips/${id}`);
      setTrip(data.trip);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const carrier = useMemo(
    () => parseCarrierFromNotes(trip?.notes),
    [trip?.notes]
  );
  const route = useMemo(
    () => parseRouteFromText(trip?.notes),
    [trip?.notes]
  );
  const fare = useMemo(() => parseQuoteFromText(trip?.notes), [trip?.notes]);
  const humanNotes = useMemo(
    () => publicListingNotes(trip?.notes ?? ""),
    [trip?.notes]
  );
  const [mapHeaders, setMapHeaders] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!route) return;
    void getToken().then((token) => {
      if (!token) return;
      const bearer = `Bearer ${token}`;
      setMapHeaders({
        Authorization: bearer,
        "X-Rfacto-Authorization": bearer,
      });
    });
  }, [route]);

  if (loading) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen>
        <ErrorText>{error || "Voyage introuvable"}</ErrorText>
      </Screen>
    );
  }

  const isCourse = trip.lyftKind === "course";
  const lane =
    route?.from.address && route.to.address
      ? `${route.from.address} → ${route.to.address}`
      : `${trip.fromCity} → ${trip.toCity}`;
  const seatsOffered = trip.seatsOffered ?? trip.weightKg;
  const clientPrice = publicClientPriceAmount(fare, {
    kind: isCourse ? "course" : "colis",
    seatsOffered,
  });
  const mapUrl = route ? mediaUrl(mapsPreviewPath(route)) : null;

  return (
    <Screen>
      <ScrollView>
        <Title>{lane}</Title>
        <Card>
          <Muted>
            {isCourse ? t("community_kind_ride") : t("community_kind_parcel")}
            {trip.departAt ? ` · ${formatDate(trip.departAt)}` : ""}
          </Muted>
          {mapUrl ? (
            <Image
              source={{
                uri: mapUrl,
                headers: mapHeaders,
              }}
              style={{
                width: "100%",
                height: 160,
                borderRadius: 12,
                marginTop: 10,
              }}
              resizeMode="contain"
            />
          ) : null}
          {route?.distanceKm != null ? (
            <Muted>
              {route.distanceKm} km
              {route.durationMin
                ? ` · ${formatDriveDuration(route.durationMin)}`
                : ""}
            </Muted>
          ) : null}
          <Muted>
            {transportModeLabel(trip.transportMode, locale)}
            {trip.transportType
              ? ` · ${transportTypeLabel(trip.transportMode, trip.transportType, locale)}`
              : ""}
          </Muted>
          {isCourse ? (
            <Muted>
              {trip.seatsRemaining != null
                ? t("book_seats_remaining").replace(
                    "{n}",
                    String(trip.seatsRemaining)
                  )
                : `${trip.weightKg} ${t("lyft_seats").toLowerCase()}`}
            </Muted>
          ) : (
            <Muted>{trip.weightKg} kg</Muted>
          )}
          {clientPrice != null ? (
            <Muted>
              {formatMoney(clientPrice, trip.currency || fare?.currency || "CAD")}
              {isCourse ? ` ${t("course_card_per_seat")}` : ""}
            </Muted>
          ) : null}
          <Muted>
            {isCourse ? "Chauffeur" : "Voyageur"} : {trip.user.displayName}
          </Muted>
        </Card>
        {carrier.vehicle ? (
          <Card>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>
              {t("vehicle_section")}
            </Text>
            <Muted>
              {t("vehicle_plate")} : {carrier.vehicle.plate}
            </Muted>
            <Muted>
              {t("vehicle_license")} : {carrier.vehicle.licenseNumber}
            </Muted>
            {carrier.vehicle.photoUrl ? (
              <Image
                source={{ uri: mediaUrl(carrier.vehicle.photoUrl) }}
                style={{
                  width: "100%",
                  height: 160,
                  borderRadius: 10,
                  marginTop: 8,
                }}
              />
            ) : null}
          </Card>
        ) : null}
        {carrier.commercial ? (
          <Card>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>
              {t("commercial_section")}
            </Text>
            <Muted>{carrier.commercial.company}</Muted>
            <Muted>
              {t("commercial_matricule")} : {carrier.commercial.matricule}
            </Muted>
            {carrier.commercial.insurance ? (
              <Muted>
                {t("commercial_insurance")} : {carrier.commercial.insurance}
              </Muted>
            ) : null}
            <Muted>
              {t("commercial_base")} : {carrier.commercial.base}
            </Muted>
          </Card>
        ) : null}
        {humanNotes ||
        (trip.acceptedGoods &&
          trip.acceptedGoods.trim() &&
          trip.acceptedGoods.trim().toLowerCase() !== "passagers") ? (
          <Card>
            {trip.acceptedGoods &&
            trip.acceptedGoods.trim().toLowerCase() !== "passagers" ? (
              <>
                <Text style={{ fontWeight: "700", color: colors.foreground }}>
                  {t("accepted_goods")}
                </Text>
                <Muted>{publicListingNotes(trip.acceptedGoods)}</Muted>
              </>
            ) : null}
            {humanNotes ? <Muted>{humanNotes}</Muted> : null}
          </Card>
        ) : null}
        <ErrorText>{error}</ErrorText>
        {user?.id === trip.userId ? (
          <>
            <Button
              label="Suivi GPS"
              onPress={() => router.push(`/trip/${id}/live`)}
            />
            <Button
              label={t("edit")}
              variant="outline"
              onPress={() => router.push(`/trip/${id}/edit`)}
            />
          </>
        ) : trip.lyftKind === "course" ? (
          <Card>
            <Text style={{ fontWeight: "700", color: colors.foreground }}>
              {t("book_seats")}
            </Text>
            <Muted>
              {trip.seatsRemaining != null && trip.seatsRemaining > 0
                ? t("book_seats_remaining").replace(
                    "{n}",
                    String(trip.seatsRemaining)
                  )
                : t("book_seats_none")}
            </Muted>
            {(trip.seatsRemaining ?? 0) > 0 ? (
              <>
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                    marginTop: 10,
                  }}
                >
                  {Array.from(
                    { length: trip.seatsRemaining ?? 1 },
                    (_, i) => i + 1
                  ).map((n) => (
                    <Pressable
                      key={n}
                      onPress={() => setSeats(n)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor:
                          seats === n ? colors.accent : colors.border,
                        backgroundColor:
                          seats === n ? colors.accentSoft : colors.surface,
                      }}
                    >
                      <Text style={{ color: colors.foreground, fontWeight: "600" }}>
                        {n}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Button
                  label={bookingBusy ? t("loading") : t("book_seats_confirm")}
                  onPress={() => {
                    void (async () => {
                      setBookingBusy(true);
                      setError("");
                      try {
                        const data = await api<{ booking: { id: string } }>(
                          `/api/trips/${trip.id}/seats`,
                          {
                            method: "POST",
                            body: JSON.stringify({ seats }),
                          }
                        );
                        router.push(`/booking/${data.booking.id}`);
                      } catch (e) {
                        const message =
                          e instanceof Error ? e.message : t("retry");
                        setError(message);
                        Alert.alert(t("book_seats"), message);
                      } finally {
                        setBookingBusy(false);
                      }
                    })();
                  }}
                />
              </>
            ) : null}
          </Card>
        ) : (
          <Button
            label="Voir les demandes / postuler"
            onPress={() => router.push("/(tabs)/requests")}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
