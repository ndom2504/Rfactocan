import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { quoteWithConfig } from "@/lib/pricing";
import { loadPricingConfig } from "@/lib/pricing-store";

const schema = z.object({
  kind: z.enum(["colis", "course"]),
  carrierType: z.enum(["particulier", "commercial"]).optional(),
  transportType: z.string().optional(),
  fromCountry: z.string().optional(),
  toCountry: z.string().optional(),
  currency: z.enum(["CAD", "USD", "EUR", "XOF", "XAF"]),
  distanceKm: z.number().positive(),
  durationMin: z.number().optional(),
  units: z.number().positive(),
  listedSeats: z.number().positive().optional(),
  parcelCategory: z.enum(["small", "medium", "large"]).optional(),
  extras: z
    .object({
      pickup: z.boolean().optional(),
      homeDelivery: z.boolean().optional(),
      urgent: z.boolean().optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  try {
    const body = schema.parse(await request.json());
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
