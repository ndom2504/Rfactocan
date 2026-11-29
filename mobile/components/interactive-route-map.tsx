import { useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import Mapbox, {
  Camera,
  LineLayer,
  MapView,
  MarkerView,
  ShapeSource,
} from "@rnmapbox/maps";
import { api, getApiUrl, getToken } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { isExpoGo } from "@/lib/push";
import { useOptionalTheme } from "@/lib/theme-context";
import { colors as lightColors } from "@/lib/theme";
import type { RouteStop } from "@/lib/route-geo";

const CAMERA_PAD = 22;
/** ~2 km so a 1.4 km hop fills Laurier-Station, not the planet. */
const MIN_SPAN_DEG = 0.018;

type Props = {
  from: RouteStop;
  to: RouteStop;
  coordinates?: [number, number][];
  live?: { lng: number; lat: number } | null;
};

function boundsOf(
  from: RouteStop,
  to: RouteStop,
  line: [number, number][]
) {
  const pts: [number, number][] =
    line.length >= 2 ? line : [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ];
  let minLng = pts[0]![0];
  let maxLng = pts[0]![0];
  let minLat = pts[0]![1];
  let maxLat = pts[0]![1];
  for (const [lng, lat] of pts) {
    minLng = Math.min(minLng, lng);
    maxLng = Math.max(maxLng, lng);
    minLat = Math.min(minLat, lat);
    maxLat = Math.max(maxLat, lat);
  }
  const midLng = (minLng + maxLng) / 2;
  const midLat = (minLat + maxLat) / 2;
  const spanLng = Math.max(maxLng - minLng, MIN_SPAN_DEG);
  const spanLat = Math.max(maxLat - minLat, MIN_SPAN_DEG);
  const padLng = spanLng * 0.22;
  const padLat = spanLat * 0.22;
  return {
    ne: [midLng + spanLng / 2 + padLng, midLat + spanLat / 2 + padLat] as [
      number,
      number,
    ],
    sw: [midLng - spanLng / 2 - padLng, midLat - spanLat / 2 - padLat] as [
      number,
      number,
    ],
  };
}

function Pin({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ alignItems: "center" }}>
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: color,
          borderWidth: 3,
          borderColor: "#fff",
          alignItems: "center",
          justifyContent: "center",
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 4,
          elevation: 3,
        }}
      >
        <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>
          {label}
        </Text>
      </View>
      <View
        style={{
          width: 8,
          height: 8,
          backgroundColor: color,
          transform: [{ rotate: "45deg" }],
          marginTop: -4,
        }}
      />
    </View>
  );
}

function StaticRoutePreview({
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
    <View style={{ width: "100%", aspectRatio: 2, backgroundColor: colors.surface2 }}>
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

export function InteractiveRouteMap(props: Props) {
  if (isExpoGo()) {
    return (
      <StaticRoutePreview from={props.from} to={props.to} live={props.live} />
    );
  }
  return <NativeInteractiveRouteMap {...props} />;
}

function NativeInteractiveRouteMap({ from, to, coordinates, live }: Props) {
  const { t } = useI18n();
  const colors = useOptionalTheme()?.colors ?? lightColors;
  const camera = useRef<ComponentRef<typeof Camera>>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const line = useMemo<[number, number][]>(() => {
    if (coordinates && coordinates.length >= 2) return coordinates;
    return [
      [from.lng, from.lat],
      [to.lng, to.lat],
    ];
  }, [coordinates, from.lat, from.lng, to.lat, to.lng]);
  const bounds = useMemo(
    () => boundsOf(from, to, line),
    [from, to, line]
  );

  useEffect(() => {
    let cancelled = false;
    void api<{ token?: string }>("/api/maps/token")
      .then((data) => {
        if (cancelled) return;
        if (!data.token) {
          setFailed(true);
          return;
        }
        Mapbox.setAccessToken(data.token);
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const cameraPad = [CAMERA_PAD, CAMERA_PAD, CAMERA_PAD, CAMERA_PAD] as [
    number,
    number,
    number,
    number,
  ];

  useEffect(() => {
    if (!ready) return;
    camera.current?.fitBounds(bounds.ne, bounds.sw, cameraPad, 350);
  }, [ready, bounds.ne, bounds.sw]);

  function recenter() {
    camera.current?.fitBounds(bounds.ne, bounds.sw, cameraPad, 450);
  }

  if (failed) {
    return (
      <View
        style={{
          height: 280,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface2,
        }}
      >
        <Text style={{ color: colors.muted }}>{t("map_fallback")}</Text>
      </View>
    );
  }

  if (!ready) {
    return (
      <View
        style={{
          height: 280,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.surface2,
        }}
      >
        <ActivityIndicator color={colors.accent} />
        <Text style={{ color: colors.muted, marginTop: 8 }}>{t("map_loading")}</Text>
      </View>
    );
  }

  const geojson = {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "LineString" as const,
      coordinates: line,
    },
  };

  return (
    <View
      style={{ height: 280, width: "100%" }}
      key={`${from.lng.toFixed(5)},${from.lat.toFixed(5)}-${to.lng.toFixed(5)},${to.lat.toFixed(5)}`}
    >
      <MapView
        style={{ flex: 1 }}
        styleURL="mapbox://styles/mapbox/streets-v12"
        scaleBarEnabled={false}
        logoEnabled={false}
        attributionEnabled
        pitchEnabled={false}
        rotateEnabled={false}
      >
        <Camera
          ref={camera}
          bounds={bounds}
          padding={{
            paddingTop: CAMERA_PAD,
            paddingBottom: CAMERA_PAD,
            paddingLeft: CAMERA_PAD,
            paddingRight: CAMERA_PAD,
          }}
          animationDuration={0}
        />
        <ShapeSource id="rfacto-route" shape={geojson}>
          <LineLayer
            id="rfacto-route-line"
            style={{
              lineColor: "#2563eb",
              lineWidth: 5.5,
              lineOpacity: 0.95,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        </ShapeSource>
        <MarkerView coordinate={[from.lng, from.lat]} allowOverlap>
          <Pin color="#28541D" label="A" />
        </MarkerView>
        <MarkerView coordinate={[to.lng, to.lat]} allowOverlap>
          <Pin color="#C2410C" label="B" />
        </MarkerView>
        {live ? (
          <MarkerView coordinate={[live.lng, live.lat]} allowOverlap>
            <Pin color="#E11D48" label="•" />
          </MarkerView>
        ) : null}
      </MapView>
      <Pressable
        onPress={recenter}
        style={{
          position: "absolute",
          right: 10,
          bottom: 10,
          backgroundColor: "rgba(255,255,255,0.94)",
          borderRadius: 10,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Text style={{ color: colors.foreground, fontSize: 12, fontWeight: "700" }}>
          {t("map_recenter")}
        </Text>
      </Pressable>
    </View>
  );
}
