export type RouteStop = {
  address: string;
  city: string;
  country: string;
  lng: number;
  lat: number;
};

export type RoutePath = {
  from: RouteStop;
  to: RouteStop;
  distanceKm?: number;
  durationMin?: number;
};

const MARKER = "[[RFACTO_ROUTE]]";

export function encodeNotesWithRoute(
  text: string | undefined,
  route: RoutePath | null
): string | undefined {
  const rest = stripRouteText(text);
  if (!route) return rest || undefined;
  const block = [
    MARKER,
    `fromAddress=${route.from.address}`,
    `fromCity=${route.from.city}`,
    `fromCountry=${route.from.country}`,
    `fromLng=${route.from.lng}`,
    `fromLat=${route.from.lat}`,
    `toAddress=${route.to.address}`,
    `toCity=${route.to.city}`,
    `toCountry=${route.to.country}`,
    `toLng=${route.to.lng}`,
    `toLat=${route.to.lat}`,
    route.distanceKm != null ? `distanceKm=${route.distanceKm}` : "",
    route.durationMin != null ? `durationMin=${route.durationMin}` : "",
    MARKER,
  ]
    .filter(Boolean)
    .join("\n");
  return rest ? `${block}\n${rest}` : block;
}

export function stripRouteText(text: string | null | undefined): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const start = raw.indexOf(MARKER);
  if (start < 0) return raw;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return raw;
  const before = raw.slice(0, start).trim();
  const after = raw.slice(end + MARKER.length).trim();
  return [before, after].filter(Boolean).join("\n").trim();
}

export function mapsPreviewPath(route: Pick<RoutePath, "from" | "to">): string {
  const q = new URLSearchParams({
    fromLng: String(route.from.lng),
    fromLat: String(route.from.lat),
    toLng: String(route.to.lng),
    toLat: String(route.to.lat),
  });
  return `/api/maps/preview?${q.toString()}`;
}

export function routeLaneLabel(
  route: RoutePath | null | undefined,
  fromCity: string,
  toCity: string
): string {
  if (route?.from.address && route.to.address) {
    return `${route.from.address} → ${route.to.address}`;
  }
  return `${fromCity} → ${toCity}`;
}

export function parseRouteFromText(
  text: string | null | undefined
): RoutePath | null {
  const raw = (text ?? "").trim();
  const start = raw.indexOf(MARKER);
  if (start < 0) return null;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return null;
  const map: Record<string, string> = {};
  for (const line of raw.slice(afterStart, end).split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const fromLng = Number(map.fromLng);
  const fromLat = Number(map.fromLat);
  const toLng = Number(map.toLng);
  const toLat = Number(map.toLat);
  if (
    !map.fromAddress ||
    !map.toAddress ||
    !Number.isFinite(fromLng) ||
    !Number.isFinite(fromLat) ||
    !Number.isFinite(toLng) ||
    !Number.isFinite(toLat)
  ) {
    return null;
  }
  return {
    from: {
      address: map.fromAddress,
      city: map.fromCity || map.fromAddress,
      country: (map.fromCountry || "CA").toUpperCase().slice(0, 2),
      lng: fromLng,
      lat: fromLat,
    },
    to: {
      address: map.toAddress,
      city: map.toCity || map.toAddress,
      country: (map.toCountry || "CA").toUpperCase().slice(0, 2),
      lng: toLng,
      lat: toLat,
    },
    distanceKm: map.distanceKm ? Number(map.distanceKm) : undefined,
    durationMin: map.durationMin ? Number(map.durationMin) : undefined,
  };
}
