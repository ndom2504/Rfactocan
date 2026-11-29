import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { InteractiveRouteMap } from "@/components/interactive-route-map";
import { Button, ErrorText, Screen } from "@/components/ui";
import { api } from "@/lib/api";
import { isExpoGo } from "@/lib/push";
import { colors } from "@/lib/theme";
import { LIVE_STATUS_LABEL_FR } from "@/lib/trip-tracking-labels";
import {
  emergencyDialHref,
  formatSosDetails,
  sosToDisputeReason,
} from "@/lib/tracking-sos";

type LiveSnapshot = {
  tripId: string;
  kind: "course" | "colis";
  status: string;
  canStart: boolean;
  canPing: boolean;
  canEnd: boolean;
  driver: { displayName: string };
  fromCity: string;
  toCity: string;
  from: {
    address: string;
    city: string;
    country: string;
    lng: number;
    lat: number;
  } | null;
  to: {
    address: string;
    city: string;
    country: string;
    lng: number;
    lat: number;
  } | null;
  coordinates?: [number, number][];
  etaAt: string | null;
  remainingKm: number | null;
  lastLat: number | null;
  lastLng: number | null;
  lastFixAt: string | null;
  lastFixStale: boolean;
  passengerCount: number;
  parcelCount: number;
  helpBookingId?: string | null;
  atPickup?: boolean;
  boarded?: boolean;
  canMarkAtPickup?: boolean;
  canMarkBoarded?: boolean;
};

function clock(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("fr-CA", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TripLiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<LiveSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosDetails, setSosDetails] = useState("");
  const watchRef = useRef<{ remove: () => void } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const snap = await api<LiveSnapshot>(`/api/trips/${id}/tracking`);
      setData(snap);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    }
  }, [id]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 4000);
    return () => clearInterval(t);
  }, [load]);

  async function post(body: Record<string, unknown>) {
    if (!id) return;
    setBusy(true);
    try {
      const snap = await api<LiveSnapshot>(`/api/trips/${id}/tracking`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setData(snap);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setBusy(false);
    }
  }

  async function readFix() {
    const Location = await import("expo-location");
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") throw new Error("Permission GPS refusée");
    return Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
  }

  async function start() {
    try {
      const pos = await readFix();
      await post({
        action: "start",
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
      });
    } catch (e) {
      Alert.alert(
        "GPS",
        e instanceof Error ? e.message : "Position indisponible"
      );
      await post({ action: "start" });
    }
  }

  useEffect(() => {
    if (!id || !data?.canPing || isExpoGo()) return;
    let cancelled = false;
    void (async () => {
      try {
        const Location = await import("expo-location");
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted" || cancelled) return;
        try {
          await Location.requestBackgroundPermissionsAsync();
        } catch {
          /* iOS / Play may deny; foreground watch still runs */
        }
        watchRef.current = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: 10000,
            distanceInterval: 40,
          },
          (pos) => {
            void api(`/api/trips/${id}/tracking`, {
              method: "POST",
              body: JSON.stringify({
                action: "ping",
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
                accuracyM: pos.coords.accuracy,
                heading: pos.coords.heading,
                speedMps: pos.coords.speed,
              }),
            }).catch(() => {});
          }
        );
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
      watchRef.current?.remove();
      watchRef.current = null;
    };
  }, [data?.canPing, id]);

  if (!data && !error) {
    return (
      <Screen>
        <ActivityIndicator color={colors.accent} />
      </Screen>
    );
  }

  return (
    <Screen style={{ padding: 0 }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {data?.from && data?.to ? (
          <InteractiveRouteMap
            from={data.from}
            to={data.to}
            coordinates={data.coordinates}
            live={
              data.lastLng != null && data.lastLat != null
                ? { lng: data.lastLng, lat: data.lastLat }
                : null
            }
          />
        ) : (
          <View
            style={{
              height: 220,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.surface2,
            }}
          >
            <Text style={{ color: colors.muted }}>Carte en attente</Text>
          </View>
        )}
        <View style={{ padding: 16, gap: 10 }}>
          <Text
            style={{
              fontSize: 12,
              fontWeight: "800",
              letterSpacing: 0.6,
              color: colors.accent,
              textTransform: "uppercase",
            }}
          >
            {LIVE_STATUS_LABEL_FR[data?.status ?? ""] ?? data?.status}
          </Text>
          <Text style={{ fontSize: 22, fontWeight: "800", color: colors.foreground }}>
            {data?.fromCity} → {data?.toCity}
          </Text>
          <Text style={{ color: colors.muted }}>
            {data?.driver.displayName} ·{" "}
            {data?.kind === "colis"
              ? `${data.parcelCount} colis`
              : `${data?.passengerCount ?? 0} passager(s)`}
          </Text>
          <Text style={{ color: colors.foreground }}>
            Restant : {data?.remainingKm != null ? `${data.remainingKm} km` : "—"}
          </Text>
          <Text style={{ color: colors.foreground }}>
            Arrivée estimée : {clock(data?.etaAt ?? null)}
          </Text>
          <Text style={{ color: data?.lastFixStale ? "#b45309" : colors.muted }}>
            Dernière position :{" "}
            {data?.lastFixStale
              ? `ancienne · ${clock(data.lastFixAt)}`
              : clock(data?.lastFixAt ?? null)}
          </Text>
          {data?.lastFixStale ? (
            <Text style={{ color: "#b45309", fontSize: 13 }}>
              Signal GPS coupé ou trop ancien. Le chauffeur est relancé ; la
              dernière position connue reste affichée.
            </Text>
          ) : null}
          {error ? <ErrorText>{error}</ErrorText> : null}
          {data?.canMarkAtPickup ? (
            <Button
              disabled={busy}
              variant="outline"
              label="Arrivé au point de départ"
              onPress={() =>
                void post({ action: "milestone", milestone: "AT_PICKUP" })
              }
            />
          ) : null}
          {data?.canMarkBoarded ? (
            <Button
              disabled={busy}
              variant="outline"
              label="Passager embarqué"
              onPress={() =>
                void post({ action: "milestone", milestone: "BOARDED" })
              }
            />
          ) : null}
          {data?.atPickup ? (
            <Text style={{ color: colors.muted, fontSize: 12 }}>
              Point de départ : sur place
              {data.boarded ? " · passager à bord" : ""}.
            </Text>
          ) : null}
          {data?.canStart ? (
            <Button
              disabled={busy}
              label="Démarrer le trajet"
              onPress={() => void start()}
            />
          ) : null}
          {data?.canEnd ? (
            <Button
              disabled={busy}
              variant="outline"
              label="Terminer le suivi"
              onPress={() => void post({ action: "end" })}
            />
          ) : null}
          <Button
            variant="danger"
            label="Assistance / SOS"
            onPress={() => setSosOpen((v) => !v)}
          />
          {sosOpen ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                Rfacto n’appelle pas les secours. En danger immédiat, composez le
                911.
              </Text>
              <Button
                variant="outline"
                label="Appeler le 911"
                onPress={() => void Linking.openURL(emergencyDialHref())}
              />
              <TextInput
                value={sosDetails}
                onChangeText={setSosDetails}
                placeholder="Décrivez la situation…"
                multiline
                style={{
                  minHeight: 72,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  padding: 10,
                  color: colors.foreground,
                }}
              />
              <Button
                label="Envoyer l’alerte au support"
                disabled={busy}
                onPress={() => {
                  const bookingId = data?.helpBookingId;
                  if (!bookingId) {
                    Alert.alert("SOS", "Aucune réservation liée.");
                    return;
                  }
                  if (sosDetails.trim().length < 10) {
                    Alert.alert("SOS", "Décrivez la situation (10 caractères min.).");
                    return;
                  }
                  void (async () => {
                    try {
                      await api("/api/disputes", {
                        method: "POST",
                        body: JSON.stringify({
                          bookingId,
                          reason: sosToDisputeReason("OTHER"),
                          details: formatSosDetails({
                            category: "OTHER",
                            details: sosDetails,
                            tripId: id ?? "",
                            latitude: data?.lastLat,
                            longitude: data?.lastLng,
                          }),
                        }),
                      });
                      Alert.alert(
                        "Alerte envoyée",
                        "Le support Rfacto a été notifié. Composez le 911 si vous êtes en danger."
                      );
                      setSosOpen(false);
                    } catch (e) {
                      Alert.alert(
                        "SOS",
                        e instanceof Error ? e.message : "Envoi impossible"
                      );
                    }
                  })();
                }}
              />
            </View>
          ) : null}
          <Pressable onPress={() => router.back()} style={{ paddingVertical: 8 }}>
            <Text style={{ color: colors.accent, fontWeight: "700" }}>Retour</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}
