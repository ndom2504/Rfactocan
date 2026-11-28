import { mapboxAccessToken } from "@/lib/mapbox-server";
import { estimateDriving, type RouteStop } from "@/lib/route-geo";

export type DrivingRoute = {
  distanceKm: number;
  durationMin: number;
  coordinates: [number, number][];
};

export async function fetchDrivingRoute(
  from: { lng: number; lat: number },
  to: { lng: number; lat: number }
): Promise<DrivingRoute | null> {
  const token = mapboxAccessToken();
  if (!token) {
    const est = estimateDriving(
      { address: "", city: "", country: "CA", ...from },
      { address: "", city: "", country: "CA", ...to }
    );
    return {
      ...est,
      coordinates: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
    };
  }
  try {
    const url = new URL(
      `https://api.mapbox.com/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}`
    );
    url.searchParams.set("access_token", token);
    url.searchParams.set("geometries", "geojson");
    url.searchParams.set("overview", "full");
    url.searchParams.set("language", "fr");
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: Array<{
        distance: number;
        duration: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };
    const route = data.routes?.[0];
    if (!route) return null;
    return {
      distanceKm: Math.round((route.distance / 1000) * 10) / 10,
      durationMin: Math.max(1, Math.round(route.duration / 60)),
      coordinates: route.geometry?.coordinates ?? [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
    };
  } catch (error) {
    console.error("[mapbox-driving]", error);
    return null;
  }
}

export async function geocodePlace(
  query: string,
  country?: string | null
): Promise<RouteStop | null> {
  const q = query.trim();
  if (q.length < 2) return null;
  const token = mapboxAccessToken();
  if (!token) return null;
  try {
    const url = new URL(
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json`
    );
    url.searchParams.set("access_token", token);
    url.searchParams.set("limit", "1");
    url.searchParams.set("language", "fr");
    url.searchParams.set("types", "address,poi,place,locality,neighborhood");
    const cc = (country || "").trim().toLowerCase();
    if (/^[a-z]{2}$/.test(cc)) url.searchParams.set("country", cc);
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: Array<{
        place_name?: string;
        text?: string;
        center?: [number, number];
        context?: Array<{ id: string; text?: string; short_code?: string }>;
      }>;
    };
    const feature = data.features?.[0];
    const center = feature?.center;
    if (!feature || !center || center.length < 2) return null;
    let countryCode = (country || "CA").toUpperCase().slice(0, 2);
    let city = feature.text || q;
    for (const ctx of feature.context ?? []) {
      if (ctx.id.startsWith("country") && ctx.short_code) {
        countryCode = ctx.short_code.replace(/^..-/, "").toUpperCase().slice(-2);
      }
      if (ctx.id.startsWith("place") && ctx.text) city = ctx.text;
    }
    return {
      address: feature.place_name || q,
      city,
      country: countryCode,
      lng: center[0],
      lat: center[1],
    };
  } catch (error) {
    console.error("[mapbox-geocode]", error);
    return null;
  }
}
