import { z } from "zod";

export const quoteRequestSchema = z.object({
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
  parcelCategory: z
    .enum([
      "small",
      "medium",
      "large",
      "xl",
      "heavy",
      "bulk",
      "pallet",
      "freight",
    ])
    .optional(),
  extras: z
    .object({
      pickup: z.boolean().optional(),
      homeDelivery: z.boolean().optional(),
      urgent: z.boolean().optional(),
    })
    .optional(),
});
