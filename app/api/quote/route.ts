import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { quoteWithConfig } from "@/lib/pricing";
import { loadPricingConfig } from "@/lib/pricing-store";
import { quoteRequestSchema } from "@/lib/quote-schema";

export async function POST(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  try {
    const body = quoteRequestSchema.parse(await request.json());
    const config = await loadPricingConfig();
    const quote = quoteWithConfig(
      {
        kind: body.kind,
        carrierType: body.carrierType ?? "particulier",
        transportType: body.transportType ?? "CAR",
        fromCountry: body.fromCountry ?? "CA",
        toCountry: body.toCountry ?? "CA",
        currency: body.currency,
        distanceKm: body.distanceKm,
        durationMin: body.durationMin ?? 1,
        units: body.units,
        listedSeats: body.listedSeats,
        parcelCategory: body.parcelCategory,
        extras: body.extras,
      },
      config
    );
    if (!quote) {
      return NextResponse.json({ error: "Tarif indisponible" }, { status: 422 });
    }
    return NextResponse.json({ quote });
  } catch (e) {
    if (e instanceof z.ZodError) {
      return NextResponse.json({ error: "Itinéraire incomplet" }, { status: 400 });
    }
    return NextResponse.json({ error: "Tarif indisponible" }, { status: 500 });
  }
}
