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
  const fromLng = Number(searchParams.get("fromLng"));
  const fromLat = Number(searchParams.get("fromLat"));
  const toLng = Number(searchParams.get("toLng"));
  const toLat = Number(searchParams.get("toLat"));
  if (![fromLng, fromLat, toLng, toLat].every((n) => Number.isFinite(n))) {
    return NextResponse.json({ error: "Itinéraire incomplet" }, { status: 400 });
  }
  const overlay = [
    `pin-l-a+28541d(${fromLng},${fromLat})`,
    `pin-l-b+d8b24c(${toLng},${toLat})`,
  ].join(",");
  const url = new URL(
    `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${overlay}/auto/800x400@2x`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("padding", "60");
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) {
    return NextResponse.json({ error: "Carte indisponible" }, { status: 502 });
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return new NextResponse(buf, {
    headers: {
      "Content-Type": res.headers.get("content-type") || "image/png",
      "Cache-Control": "private, max-age=120",
    },
  });
}
