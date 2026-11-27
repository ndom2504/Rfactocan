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
}: {
  from: RouteStop;
  to: RouteStop;
  coordinates?: [number, number][];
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
  const uri = `${getApiUrl()}/api/maps/preview?fromLng=${from.lng}&fromLat=${from.lat}&toLng=${to.lng}&toLat=${to.lat}`;
  return (
    <View style={{ height: 280, width: "100%", backgroundColor: colors.surface2 }}>
      <Image
        source={{ uri, headers }}
        style={{ width: "100%", height: "100%" }}
        resizeMode="cover"
        accessibilityLabel={t("map_fallback")}
      />
    </View>
  );
}
