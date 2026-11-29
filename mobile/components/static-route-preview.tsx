import { useEffect, useState } from "react";
import { Image, Text, View } from "react-native";
import { getApiUrl, getToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import type { RouteStop } from "@/lib/route-geo";

/** Static Mapbox preview for Expo Go / web — does not import @rnmapbox/maps. */
export function StaticRoutePreview({
  from,
  to,
  live,
}: {
  from: RouteStop;
  to: RouteStop;
  live?: { lng: number; lat: number } | null;
}) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [headers, setHeaders] = useState<Record<string, string>>({});
  useEffect(() => {
    void getToken().then((token) => {
      if (!token) return;
      const bearer = `Bearer ${token}`;
      setHeaders({
        Authorization: bearer,
        "X-Rfacto-Authorization": bearer,
      });
    });
  }, []);
  const q = new URLSearchParams({
    fromLng: String(from.lng),
    fromLat: String(from.lat),
    toLng: String(to.lng),
    toLat: String(to.lat),
  });
  if (live) {
    q.set("liveLng", String(live.lng));
    q.set("liveLat", String(live.lat));
  }
  const uri = `${getApiUrl()}/api/maps/preview?${q.toString()}`;
  const [failed, setFailed] = useState(false);
  const [dataUri, setDataUri] = useState<string | null>(null);
  useEffect(() => {
    if (!headers.Authorization) return;
    let cancelled = false;
    setFailed(false);
    setDataUri(null);
    void (async () => {
      try {
        const res = await fetch(uri, { headers, cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = "";
        for (let i = 0; i < bytes.length; i++) {
          binary += String.fromCharCode(bytes[i]!);
        }
        const mime = res.headers.get("content-type") || "image/png";
        const src = `data:${mime};base64,${btoa(binary)}`;
        if (!cancelled) setDataUri(src);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [uri, headers.Authorization]);
  if (!headers.Authorization || (!failed && !dataUri)) {
    return (
      <View
        style={{
          width: "100%",
          aspectRatio: 2,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface2,
        }}
      >
        <Text style={{ color: colors.muted }}>{t("map_loading")}</Text>
      </View>
    );
  }
  return (
    <View
      style={{
        width: "100%",
        aspectRatio: 2,
        backgroundColor: colors.surface2,
      }}
    >
      {failed || !dataUri ? (
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <Text style={{ color: colors.muted, textAlign: "center" }}>
            {t("map_fallback")}
          </Text>
        </View>
      ) : (
        <Image
          source={{ uri: dataUri }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="contain"
          accessibilityLabel={t("map_fallback")}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}
