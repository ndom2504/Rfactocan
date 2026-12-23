import { haversineMeters } from "@/lib/trip-tracking-geo";

export type MapSuggestion = {
  id: string;
  address: string;
  city: string;
  country: string;
  lng: number;
  lat: number;
};

/** Drop only overseas homonyms. Canada-wide trips stay selectable. */
const SAME_TOWN_MAX_KM = 8000;

export function isSaneLatLng(lat: number, lng: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function distanceKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
) {
  return haversineMeters(a.lat, a.lng, b.lat, b.lng) / 1000;
}

/** Drop far-away homonyms when the other pin is already known (ex. Talbot QC vs Afrique). */
export function filterNearbySuggestions(
  hits: MapSuggestion[],
  proximity: { lat: number; lng: number } | null,
  maxKm = SAME_TOWN_MAX_KM
) {
  const sane = hits.filter((hit) => isSaneLatLng(hit.lat, hit.lng));
  if (!proximity || !isSaneLatLng(proximity.lat, proximity.lng)) {
    return sane;
  }
  const nearby = sane.filter(
    (hit) =>
      haversineMeters(proximity.lat, proximity.lng, hit.lat, hit.lng) / 1000 <=
      maxKm
  );
  return nearby.length ? nearby : sane.slice(0, 3);
}

export function suggestQueryWithAnchor(
  query: string,
  anchor: { city?: string | null; country?: string | null } | null
) {
  const q = query.trim();
  if (!anchor?.city) return q;
  const city = anchor.city.trim();
  if (!city) return q;
  if (q.toLowerCase().includes(city.toLowerCase())) return q;
  const country = (anchor.country || "CA").trim();
  return `${q}, ${city}, ${country}`;
}

export function mapsSuggestSearchParams(input: {
  q: string;
  proximity?: { lat: number; lng: number } | null;
  country?: string | null;
  anchor?: { city?: string | null; country?: string | null } | null;
}) {
  const q = suggestQueryWithAnchor(input.q, input.anchor ?? null);
  const params = new URLSearchParams({ q });
  const prox = input.proximity;
  if (prox && isSaneLatLng(prox.lat, prox.lng)) {
    params.set("proximityLng", String(prox.lng));
    params.set("proximityLat", String(prox.lat));
  }
  const country = (input.country || input.anchor?.country || "").trim();
  if (country.length === 2) params.set("country", country.toLowerCase());
  return params;
}
