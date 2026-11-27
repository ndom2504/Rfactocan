import { useEffect, useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { api, getApiUrl, getToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import type { RoutePath, RouteStop } from "@/lib/route-geo";

type Suggestion = RouteStop & { id: string };

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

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
  const [previewUri, setPreviewUri] = useState("");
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
        `/api/maps/suggest?q=${encodeURIComponent(q)}`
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
      void api<{ suggestions?: Suggestion[] }>(
        `/api/maps/suggest?q=${encodeURIComponent(q)}`
      )
        .then((data) => setToHits(data.suggestions ?? []))
        .catch(() => setToHits([]));
    }, 280);
    return () => clearTimeout(handle);
  }, [toQuery]);

  useEffect(() => {
    if (!from || !to) {
      setEta(null);
      setPreviewUri("");
      onChangeRef.current(null);
      return;
    }
    const params = new URLSearchParams({
      fromLng: String(from.lng),
      fromLat: String(from.lat),
      toLng: String(to.lng),
      toLat: String(to.lat),
    });
    void api<{ distanceKm?: number; durationMin?: number }>(
      `/api/maps/directions?${params}`
    )
      .then((data) => {
        if (!data.distanceKm) {
          onChangeRef.current({ from, to });
          return;
        }
        setEta({ km: data.distanceKm, min: data.durationMin ?? 1 });
        onChangeRef.current({
          from,
          to,
          distanceKm: data.distanceKm,
          durationMin: data.durationMin,
        });
      })
      .catch(() => onChangeRef.current({ from, to }));

    void (async () => {
      try {
        const token = await getToken();
        const headers = new Headers();
        if (token) headers.set("Authorization", `Bearer ${token}`);
        const res = await fetch(
          `${getApiUrl()}/api/maps/preview?${params}`,
          { headers }
        );
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        setPreviewUri(`data:image/png;base64,${arrayBufferToBase64(buf)}`);
      } catch {
        setPreviewUri("");
      }
    })();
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
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{
              maxHeight: 180,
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
          </ScrollView>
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
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{
              maxHeight: 180,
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
          </ScrollView>
        ) : null}
      </View>
      <View
        style={{
          height: 180,
          borderRadius: 12,
          overflow: "hidden",
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {previewUri ? (
          <Image
            source={{ uri: previewUri }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
          />
        ) : (
          <Text style={{ color: colors.muted, textAlign: "center", padding: 16 }}>
            {t("map_need_both")}
          </Text>
        )}
      </View>
      {eta ? (
        <Text style={{ color: colors.muted }}>
          {t("map_eta")
            .replace("{km}", String(eta.km))
            .replace("{min}", String(eta.min))}
        </Text>
      ) : null}
    </View>
  );
}
