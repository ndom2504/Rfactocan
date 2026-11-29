import { NextResponse } from "next/server";

export const FEATURE_RETIRED =
  "Cette fonction n’est plus disponible. Rfacto propose les courses et les colis.";

export function featureRetiredResponse() {
  return NextResponse.json({ error: FEATURE_RETIRED }, { status: 410 });
}
