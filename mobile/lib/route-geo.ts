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
