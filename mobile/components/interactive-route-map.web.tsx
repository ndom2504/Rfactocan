import { Image, Text, View } from "react-native";
import { getApiUrl, getToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import type { RouteStop } from "@/lib/route-geo";
import { useEffect, useState } from "react";

export function InteractiveRouteMap({
  from,
  to,
  live,
}: {
  from: RouteStop;
  to: RouteStop;
  coordinates?: [number, number][];
  live?: { lng: number; lat: number } | null;
}) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const [headers, setHeaders] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState(false);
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
  useEffect(() => {
    setFailed(false);
  }, [uri]);

  if (!headers.Authorization) {
    return (
      <View
        style={{
          height: 280,
          width: "100%",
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
    <View style={{ height: 280, width: "100%", backgroundColor: colors.surface2 }}>
      {failed ? (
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
          source={{ uri, headers }}
          style={{ width: "100%", height: "100%" }}
          resizeMode="cover"
          accessibilityLabel={t("map_fallback")}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}
