import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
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
import {
  ensureBackgroundTracking,
  getGpsCollectorState,
  readValidFix,
  stopBackgroundTracking,
  subscribeGpsCollector,
  type GpsCollectorStatus,
} from "@/lib/background-location-task";
import { colors } from "@/lib/theme";
import { TrackingTrustCard } from "@/components/tracking-trust-card";
import {
  LIVE_STATUS_LABEL_EN,
  LIVE_STATUS_LABEL_FR,
} from "@/lib/trip-tracking-labels";
import type { TrackingTrust } from "@/lib/trip-tracking-trust";
import { useI18n } from "@/lib/i18n";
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
  trust?: TrackingTrust;
};

function clock(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("fr-CA", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

const COLLECTOR_LABEL_FR: Record<GpsCollectorStatus, string> = {
  ready: "GPS prêt",
  permission_denied: "Permission manquante",
  unavailable: "GPS indisponible",
  active: "Suivi actif",
  sync_pending: "Synchronisation en attente",
  interrupted: "Suivi interrompu",
  expo_go: "Build natif requis (pas Expo Go)",
};

const COLLECTOR_LABEL_EN: Record<GpsCollectorStatus, string> = {
  ready: "GPS ready",
  permission_denied: "Permission missing",
  unavailable: "GPS unavailable",
  active: "Tracking active",
  sync_pending: "Waiting to sync",
  interrupted: "Tracking interrupted",
  expo_go: "Native build required (not Expo Go)",
};

export default function TripLiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { locale } = useI18n();
  const [data, setData] = useState<LiveSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sosOpen, setSosOpen] = useState(false);
  const [sosDetails, setSosDetails] = useState("");
  const [collector, setCollector] = useState(getGpsCollectorState);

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
    if (!id) return false;
    setBusy(true);
    try {
      const snap = await api<LiveSnapshot>(`/api/trips/${id}/tracking`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setData(snap);
      setError("");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function start() {
    try {
      const pos = await readValidFix();
      const ok = await post({
        action: "start",
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracyM: pos.coords.accuracy,
        recordedAt: new Date(pos.timestamp || Date.now()).toISOString(),
      });
      if (ok && id) await ensureBackgroundTracking(id);
    } catch (e) {
      Alert.alert(
        "GPS",
        e instanceof Error ? e.message : "Position indisponible"
      );
    }
  }

  useEffect(() => {
    return subscribeGpsCollector(setCollector);
  }, []);

  useEffect(() => {
    if (!id || !data) return;
    if (data.canPing) {
      void ensureBackgroundTracking(id);
      return;
    }
    if (getGpsCollectorState().tripId === id) {
      void stopBackgroundTracking();
    }
  }, [data?.canPing, id, data]);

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
              data.lastLng != null &&
              data.lastLat != null &&
              !data.lastFixStale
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
          {(data?.canStart || data?.canPing || data?.canEnd) && (
            <Text
              style={{
                fontSize: 13,
                color:
                  collector.status === "active"
                    ? colors.accent
                    : collector.status === "sync_pending"
                      ? "#b45309"
                      : collector.status === "interrupted" ||
                          collector.status === "permission_denied" ||
                          collector.status === "unavailable" ||
                          collector.status === "expo_go"
                        ? "#b91c1c"
                        : colors.muted,
              }}
            >
              {(locale.toLowerCase().startsWith("en")
                ? COLLECTOR_LABEL_EN
                : COLLECTOR_LABEL_FR)[collector.status]}
              {collector.queued
                ? locale.toLowerCase().startsWith("en")
                  ? ` · ${collector.queued} point(s) waiting`
                  : ` · ${collector.queued} point(s) en attente`
                : ""}
              {collector.lastError ? ` · ${collector.lastError}` : ""}
            </Text>
          )}
          <Text
            style={{
              fontSize: 12,
              fontWeight: "800",
              letterSpacing: 0.6,
              color: colors.accent,
              textTransform: "uppercase",
            }}
          >
            {(locale.toLowerCase().startsWith("en")
              ? LIVE_STATUS_LABEL_EN
              : LIVE_STATUS_LABEL_FR)[data?.status ?? ""] ?? data?.status}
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
          {data?.trust ? (
            <TrackingTrustCard trust={data.trust} locale={locale} />
          ) : null}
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
              onPress={() => {
                void (async () => {
                  const ok = await post({ action: "end" });
                  if (ok) await stopBackgroundTracking();
                })();
              }}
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
