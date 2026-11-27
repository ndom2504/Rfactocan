import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { mapboxAccessToken } from "@/lib/mapbox-server";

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
  const url = new URL(
    `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("autocomplete", "true");
  url.searchParams.set("limit", "6");
  url.searchParams.set("language", "fr");
  url.searchParams.set("country", "ca,us,fr,be,ch,ht,sn,ci,cm,cd,mg,ma");
  url.searchParams.set("types", "address,poi,place,neighborhood,locality");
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
  const suggestions = (data.features ?? [])
    .map((feature) => {
      const center = feature.center;
      if (!center || center.length < 2) return null;
      let country = "";
      let city = feature.text;
      for (const ctx of feature.context ?? []) {
        if (ctx.id.startsWith("country") && ctx.short_code) {
          country = ctx.short_code.replace(/^..-/, "").toUpperCase().slice(-2);
        }
        if (ctx.id.startsWith("place") && ctx.text) city = ctx.text;
      }
      if (feature.place_type?.includes("place")) city = feature.text;
      return {
        id: feature.id,
        address: feature.place_name,
        city,
        country: country || "CA",
        lng: center[0],
        lat: center[1],
      };
    })
    .filter(Boolean);
  return NextResponse.json({ suggestions });
}
