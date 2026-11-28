import { useCallback, useEffect, useState } from "react";
import { Linking, Text, View } from "react-native";
import { InteractiveRouteMap } from "@/components/interactive-route-map";
import { Button, Muted } from "@/components/ui";
import { api } from "@/lib/api";
import { colors } from "@/lib/theme";
import type { RouteStop } from "@/lib/route-geo";

export type NavigatePayload = {
  phase: "pickup" | "dropoff" | null;
  status: string;
  instruction?: string | null;
  hint?: string | null;
  confirmLabel?: string | null;
  confirmStatus?: "HANDED_OVER" | "IN_TRANSIT" | "DELIVERED";
  destination?: RouteStop | null;
  origin?: RouteStop | null;
  pickup?: RouteStop | null;
  dropoff?: RouteStop | null;
  distanceKm?: number | null;
  durationMin?: number | null;
  coordinates?: [number, number][];
  mapsUrl?: string | null;
  needLocation?: boolean;
  error?: string;
};

type Props = {
  bookingId: string;
  enabled: boolean;
  busy?: boolean;
  onConfirm: (status: string) => Promise<void> | void;
};

async function readFix() {
  const Location = await import("expo-location");
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") return null;
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  return { lng: pos.coords.longitude, lat: pos.coords.latitude };
}

export function DriverNavigatePanel({
  bookingId,
  enabled,
  busy,
  onConfirm,
}: Props) {
  const [data, setData] = useState<NavigatePayload | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!enabled || !bookingId) return;
    setLoading(true);
    try {
      const fix = await readFix().catch(() => null);
      const q = new URLSearchParams();
      if (fix) {
        q.set("fromLng", String(fix.lng));
        q.set("fromLat", String(fix.lat));
      }
      const qs = q.toString();
      const payload = await api<NavigatePayload>(
        `/api/bookings/${bookingId}/navigate${qs ? `?${qs}` : ""}`
      );
      setData(payload);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Itinéraire indisponible");
    } finally {
      setLoading(false);
    }
  }, [bookingId, enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!enabled) return null;
  if (!data?.phase) {
    return error ? <Muted>{error}</Muted> : null;
  }

  const dest = data.destination;
  const from =
    data.origin ??
    (data.phase === "dropoff" ? data.pickup : dest) ??
    dest;
  const eta =
    data.distanceKm != null && data.durationMin != null
      ? `${data.distanceKm} km · ${data.durationMin} min`
      : null;

  return (
    <View style={{ marginTop: 12, gap: 8 }}>
      <Text
        style={{
          fontWeight: "800",
          fontSize: 18,
          color: colors.foreground,
        }}
      >
        {data.instruction}
      </Text>
      {dest ? (
        <Text style={{ fontWeight: "600", color: colors.foreground }}>
          {dest.address}
        </Text>
      ) : null}
      {eta ? (
        <Text style={{ color: colors.accent, fontWeight: "700" }}>{eta}</Text>
      ) : data.needLocation ? (
        <Muted>Activez la localisation pour voir distance et temps.</Muted>
      ) : null}
      {data.hint ? <Muted>{data.hint}</Muted> : null}
      {from && dest ? (
        <View
          style={{
            height: 220,
            borderRadius: 14,
            overflow: "hidden",
            marginTop: 4,
          }}
        >
          <InteractiveRouteMap
            from={from}
            to={dest}
            coordinates={data.coordinates}
            live={data.origin ? { lng: data.origin.lng, lat: data.origin.lat } : null}
          />
        </View>
      ) : null}
      {data.mapsUrl ? (
        <Button
          label="Ouvrir l’itinéraire"
          variant="outline"
          onPress={() => void Linking.openURL(data.mapsUrl!)}
        />
      ) : null}
      {data.confirmStatus && data.confirmLabel ? (
        <Button
          label={data.confirmLabel}
          onPress={() => {
            if (data.confirmStatus === "IN_TRANSIT" && data.mapsUrl) {
              void Linking.openURL(data.mapsUrl);
            }
            void onConfirm(data.confirmStatus!);
          }}
          loading={busy || loading}
        />
      ) : null}
    </View>
  );
}
