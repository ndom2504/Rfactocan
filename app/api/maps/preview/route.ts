import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { mapboxAccessToken } from "@/lib/mapbox-server";
import { decodePolyline, encodePolyline, fitStaticPolyline } from "@/lib/mapbox-static";
import { distanceKm, isSaneLatLng } from "@/lib/map-suggest";

async function drivingPolyline(
  token: string,
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number,
  overview: "full" | "simplified"
): Promise<string> {
  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/driving/${fromLng},${fromLat};${toLng},${toLat}`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("geometries", "polyline");
  url.searchParams.set("overview", overview);
  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = await res.text();
  if (!res.ok) {
    console.error("[maps/preview] Directions HTTP", res.status, body.slice(0, 400));
    return "";
  }
  let data: { code?: string; routes?: Array<{ geometry?: unknown }> };
  try {
    data = JSON.parse(body) as {
      code?: string;
      routes?: Array<{ geometry?: unknown }>;
    };
  } catch {
    console.error("[maps/preview] Directions JSON invalide");
    return "";
  }
  const geometry = data.routes?.[0]?.geometry;
  if (typeof geometry !== "string" || geometry.length < 2) {
    console.error("[maps/preview] Directions sans polyline", {
      status: res.status,
      code: data.code,
      routes: data.routes?.length ?? 0,
      overview,
    });
    return "";
  }
  return geometry;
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
  const fromLng = Number(searchParams.get("fromLng"));
  const fromLat = Number(searchParams.get("fromLat"));
  const toLng = Number(searchParams.get("toLng"));
  const toLat = Number(searchParams.get("toLat"));
  if (
    !isSaneLatLng(fromLat, fromLng) ||
    !isSaneLatLng(toLat, toLng)
  ) {
    return NextResponse.json(
      { error: "Coordonnées GPS invalides pour cet itinéraire." },
      { status: 400 }
    );
  }

  let polyline = await drivingPolyline(
    token,
    fromLng,
    fromLat,
    toLng,
    toLat,
    "full"
  );
  if (!polyline) {
    polyline = await drivingPolyline(
      token,
      fromLng,
      fromLat,
      toLng,
      toLat,
      "simplified"
    );
  }
  const pinKm = distanceKm(
    { lat: fromLat, lng: fromLng },
    { lat: toLat, lng: toLng }
  );
  const straight = encodePolyline([
    [fromLng, fromLat],
    [toLng, toLat],
  ]);
  if (!polyline) {
    polyline = straight;
    console.error("[maps/preview] repli polyline droite (Directions vide)");
  } else {
    const pts = decodePolyline(polyline);
    let farthest = 0;
    for (const [lng, lat] of pts) {
      farthest = Math.max(
        farthest,
        distanceKm({ lat, lng }, { lat: fromLat, lng: fromLng }),
        distanceKm({ lat, lng }, { lat: toLat, lng: toLng })
      );
    }
    if (farthest > Math.max(80, pinKm * 8)) {
      polyline = straight;
    }
  }

  const liveLng = Number(searchParams.get("liveLng"));
  const liveLat = Number(searchParams.get("liveLat"));
  const live =
    isSaneLatLng(liveLat, liveLng) ? { lng: liveLng, lat: liveLat } : null;

  const fitted = fitStaticPolyline(
    polyline,
    fromLng,
    fromLat,
    toLng,
    toLat,
    token,
    live
  );
  if (!fitted) {
    console.error("[maps/preview] overlay trop long même après simplification");
    return NextResponse.json({ error: "Carte indisponible" }, { status: 502 });
  }

  const attempt = await fetch(fitted.url, { cache: "no-store" });
  if (!attempt.ok) {
    const err = (await attempt.text().catch(() => "")).slice(0, 400);
    console.error("[maps/preview] Static Images HTTP", attempt.status, err);
    return NextResponse.json(
      { error: "Carte indisponible", status: attempt.status },
      { status: 502 }
    );
  }
  const buf = Buffer.from(await attempt.arrayBuffer());
  return new NextResponse(buf, {
    headers: {
      "Content-Type": attempt.headers.get("content-type") || "image/png",
      "Cache-Control": live
        ? "private, max-age=15"
        : "private, max-age=30, must-revalidate",
    },
  });
}
