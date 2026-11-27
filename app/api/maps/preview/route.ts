import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { mapboxAccessToken } from "@/lib/mapbox-server";
import { simplifyLine, staticPathOverlay } from "@/lib/mapbox-static";

async function drivingLine(
  token: string,
  fromLng: number,
  fromLat: number,
  toLng: number,
  toLat: number
): Promise<[number, number][]> {
  const url = new URL(
    `https://api.mapbox.com/directions/v5/mapbox/driving/${fromLng},${fromLat};${toLng},${toLat}`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("geometries", "geojson");
  url.searchParams.set("overview", "simplified");
  const res = await fetch(url.toString(), { cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    routes?: Array<{ geometry?: { coordinates?: [number, number][] } }>;
  };
  return data.routes?.[0]?.geometry?.coordinates ?? [];
}

function staticUrl(token: string, overlay: string) {
  const url = new URL(
    `https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/${encodeURIComponent(overlay)}/auto/800x400@2x`
  );
  url.searchParams.set("access_token", token);
  url.searchParams.set("padding", "80");
  return url;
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
  if (![fromLng, fromLat, toLng, toLat].every((n) => Number.isFinite(n))) {
    return NextResponse.json({ error: "Itinéraire incomplet" }, { status: 400 });
  }

  const rawLine = await drivingLine(token, fromLng, fromLat, toLng, toLat);
  const candidates: [number, number][][] = [
    simplifyLine(rawLine, 70),
    simplifyLine(rawLine, 36),
    simplifyLine(rawLine, 16),
    [
      [fromLng, fromLat],
      [toLng, toLat],
    ],
  ];

  let res: Response | null = null;
  for (const line of candidates) {
    const overlay = staticPathOverlay(fromLng, fromLat, toLng, toLat, line);
    const url = staticUrl(token, overlay);
    if (url.toString().length > 7800) continue;
    const attempt = await fetch(url.toString(), { cache: "no-store" });
    if (attempt.ok) {
      res = attempt;
      break;
    }
  }
  if (!res) {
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
