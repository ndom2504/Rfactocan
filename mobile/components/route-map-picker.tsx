import { useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { api } from "@/lib/api";
import { InteractiveRouteMap } from "@/components/interactive-route-map";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import {
  withRouteMetrics,
  type RoutePath,
  type RouteStop,
} from "@/lib/route-geo";

type Suggestion = RouteStop & { id: string };

export function RouteMapPicker({
  pickupLabel,
  dropoffLabel,
  onChange,
}: {
  pickupLabel?: string;
  dropoffLabel?: string;
  onChange: (route: RoutePath | null) => void;
}) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [from, setFrom] = useState<RouteStop | null>(null);
  const [to, setTo] = useState<RouteStop | null>(null);
  const [fromHits, setFromHits] = useState<Suggestion[]>([]);
  const [toHits, setToHits] = useState<Suggestion[]>([]);
  const [eta, setEta] = useState<{ km: number; min: number } | null>(null);
  const [line, setLine] = useState<[number, number][]>([]);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const q = fromQuery.trim();
    if (q.length < 3) {
      setFromHits([]);
      return;
    }
    const handle = setTimeout(() => {
      void api<{ suggestions?: Suggestion[] }>(
        `/api/maps/suggest?${new URLSearchParams({ q })}`
      )
        .then((data) => setFromHits(data.suggestions ?? []))
        .catch(() => setFromHits([]));
    }, 280);
    return () => clearTimeout(handle);
  }, [fromQuery]);

  useEffect(() => {
    const q = toQuery.trim();
    if (q.length < 3) {
      setToHits([]);
      return;
    }
    const handle = setTimeout(() => {
      const params = new URLSearchParams({ q });
      if (from) {
        const anchored = q.toLowerCase().includes(from.city.toLowerCase())
          ? q
          : `${q}, ${from.city}, ${from.country}`;
        params.set("q", anchored);
        params.set("proximityLng", String(from.lng));
        params.set("proximityLat", String(from.lat));
        if (from.country.length === 2) {
          params.set("country", from.country.toLowerCase());
        }
      }
      void api<{ suggestions?: Suggestion[] }>(`/api/maps/suggest?${params}`)
        .then((data) => setToHits(data.suggestions ?? []))
        .catch(() => setToHits([]));
    }, 280);
    return () => clearTimeout(handle);
  }, [toQuery, from]);

  useEffect(() => {
    if (!from || !to) {
      setEta(null);
      setLine([]);
      onChangeRef.current(null);
      return;
    }
    let cancelled = false;
    const fallback = withRouteMetrics({ from, to });
    setEta({ km: fallback.distanceKm ?? 0, min: fallback.durationMin ?? 1 });
    setLine([
      [from.lng, from.lat],
      [to.lng, to.lat],
    ]);
    onChangeRef.current(fallback);
    const params = new URLSearchParams({
      fromLng: String(from.lng),
      fromLat: String(from.lat),
      toLng: String(to.lng),
      toLat: String(to.lat),
    });
    void api<{
      distanceKm?: number;
      durationMin?: number;
      coordinates?: [number, number][];
    }>(`/api/maps/directions?${params}`)
      .then((data) => {
        if (cancelled || !data.distanceKm) return;
        const coordinates =
          data.coordinates && data.coordinates.length >= 2
            ? data.coordinates
            : undefined;
        if (coordinates) setLine(coordinates);
        setEta({ km: data.distanceKm, min: data.durationMin ?? 1 });
        onChangeRef.current({
          from,
          to,
          distanceKm: data.distanceKm,
          durationMin: data.durationMin ?? 1,
          coordinates,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  function pick(side: "from" | "to", hit: Suggestion) {
    if (side === "from") {
      setFrom(hit);
      setFromQuery(hit.address);
      setFromHits([]);
    } else {
      setTo(hit);
      setToQuery(hit.address);
      setToHits([]);
    }
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.foreground,
    backgroundColor: colors.surface,
  };

  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <View>
        <Text style={{ color: colors.muted, marginBottom: 6 }}>
          {pickupLabel ?? t("map_pickup")}
        </Text>
        <TextInput
          value={fromQuery}
          onChangeText={(v) => {
            setFromQuery(v);
            setFrom(null);
          }}
          placeholder={t("map_pickup_ph")}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          style={inputStyle}
        />
        {fromHits.length > 0 ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 10,
              marginTop: 4,
              backgroundColor: colors.surface,
            }}
          >
            {fromHits.map((hit) => (
              <Pressable
                key={hit.id}
                onPress={() => pick("from", hit)}
                style={{ paddingHorizontal: 12, paddingVertical: 10 }}
              >
                <Text style={{ color: colors.foreground }}>{hit.address}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <View>
        <Text style={{ color: colors.muted, marginBottom: 6 }}>
          {dropoffLabel ?? t("map_dropoff")}
        </Text>
        <TextInput
          value={toQuery}
          onChangeText={(v) => {
            setToQuery(v);
            setTo(null);
          }}
          placeholder={t("map_dropoff_ph")}
          placeholderTextColor={colors.muted}
          autoCorrect={false}
          style={inputStyle}
        />
        {toHits.length > 0 ? (
          <View
            style={{
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 10,
              marginTop: 4,
              backgroundColor: colors.surface,
            }}
          >
            {toHits.map((hit) => (
              <Pressable
                key={hit.id}
                onPress={() => pick("to", hit)}
                style={{ paddingHorizontal: 12, paddingVertical: 10 }}
              >
                <Text style={{ color: colors.foreground }}>{hit.address}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <View
        style={{
          width: "100%",
          aspectRatio: 2,
          alignSelf: "stretch",
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {from && to ? (
          <InteractiveRouteMap from={from} to={to} coordinates={line} />
        ) : (
          <Text style={{ color: colors.muted, textAlign: "center", padding: 16 }}>
            {t("map_need_both")}
          </Text>
        )}
      </View>
      {eta ? (
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <Text style={{ color: colors.foreground, fontWeight: "600" }}>
            {t("map_eta")
              .replace("{km}", String(eta.km))
              .replace("{min}", String(eta.min))}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
