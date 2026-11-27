import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { mapboxAccessToken } from "@/lib/mapbox-server";

/** Authenticated public Mapbox pk. token for native MapView. Not for git or logs. */
export async function GET(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const token = mapboxAccessToken();
  if (!token) {
    return NextResponse.json({ error: "Carte indisponible" }, { status: 503 });
  }
  return NextResponse.json({ token });
}
