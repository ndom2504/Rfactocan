import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { fetchDrivingRoute } from "@/lib/mapbox-driving";
import { isSaneLatLng } from "@/lib/map-suggest";

export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const fromLng = Number(searchParams.get("fromLng"));
  const fromLat = Number(searchParams.get("fromLat"));
  const toLng = Number(searchParams.get("toLng"));
  const toLat = Number(searchParams.get("toLat"));
  if (!isSaneLatLng(fromLat, fromLng) || !isSaneLatLng(toLat, toLng)) {
    return NextResponse.json(
      { error: "Coordonnées GPS invalides pour cet itinéraire." },
      { status: 400 }
    );
  }
  const route = await fetchDrivingRoute(
    { lng: fromLng, lat: fromLat },
    { lng: toLng, lat: toLat }
  );
  if (!route) {
    return NextResponse.json({ error: "Aucun itinéraire" }, { status: 404 });
  }
  return NextResponse.json(route);
}
