import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { mapboxAccessToken } from "@/lib/mapbox-server";
import {
  filterNearbySuggestions,
  isSaneLatLng,
  type MapSuggestion,
} from "@/lib/map-suggest";

function countryParam(raw: string | null, sessionCountry: string | null) {
  const fromQuery = (raw || "").trim().toLowerCase();
  if (/^[a-z]{2}$/.test(fromQuery)) return fromQuery;
  const fromSession = (sessionCountry || "").trim().toLowerCase();
  if (/^[a-z]{2}$/.test(fromSession)) return fromSession;
  return "ca";
}

export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const token = mapboxAccessToken();
  if (!token) {
    return NextResponse.json({ error: "Carte indisponible" }, { status: 503 });
  }
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();
  if (q.length < 3) {
    return NextResponse.json({ suggestions: [] });
  }
  const lng = Number(searchParams.get("proximityLng"));
  const lat = Number(searchParams.get("proximityLat"));
  const proximity = isSaneLatLng(lat, lng) ? { lat, lng } : null;
  const country = countryParam(searchParams.get("country"), session.country);

  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("autocomplete", "true");
  url.searchParams.set("limit", "6");
  url.searchParams.set("language", "fr");
  url.searchParams.set("country", country);
  url.searchParams.set("types", "address,poi,place,neighborhood,locality");
  if (proximity) {
    url.searchParams.set("proximity", `${proximity.lng},${proximity.lat}`);
  }
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) {
    return NextResponse.json({ suggestions: [] }, { status: 200 });
  }
  const data = (await res.json()) as {
    features?: Array<{
      id: string;
      place_name: string;
      text: string;
      center?: [number, number];
      context?: Array<{ id: string; text?: string; short_code?: string }>;
      place_type?: string[];
    }>;
  };
  const mapped = (data.features ?? [])
    .map((feature): MapSuggestion | null => {
      const center = feature.center;
      if (!center || center.length < 2) return null;
      let countryCode = "";
      let city = feature.text;
      for (const ctx of feature.context ?? []) {
        if (ctx.id.startsWith("country") && ctx.short_code) {
          countryCode = ctx.short_code.replace(/^..-/, "").toUpperCase().slice(-2);
        }
        if (ctx.id.startsWith("place") && ctx.text) city = ctx.text;
      }
      if (feature.place_type?.includes("place")) city = feature.text;
      return {
        id: feature.id,
        address: feature.place_name,
        city,
        country: countryCode || country.toUpperCase(),
        lng: center[0],
        lat: center[1],
      };
    })
    .filter((hit): hit is MapSuggestion => Boolean(hit));

  return NextResponse.json({
    suggestions: filterNearbySuggestions(mapped, proximity),
  });
}
