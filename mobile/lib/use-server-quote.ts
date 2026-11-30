import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { QuoteBreakdown, QuoteInput } from "@/lib/quote";

export function useServerQuote(input: QuoteInput | null) {
  const [quote, setQuote] = useState<QuoteBreakdown | null>(null);
  const key = input
    ? JSON.stringify({
        kind: input.kind,
        currency: input.currency,
        distanceKm: input.distanceKm,
        units: input.units,
        extras: input.extras,
        parcelCategory: input.parcelCategory,
        listedSeats: input.listedSeats,
      })
    : "";

  useEffect(() => {
    if (!input || !Number.isFinite(input.distanceKm) || input.distanceKm <= 0) {
      setQuote(null);
      return;
    }
    const timer = setTimeout(() => {
      void api<{ quote?: QuoteBreakdown }>("/api/quote", {
        method: "POST",
        body: JSON.stringify({
          ...input,
          durationMin: Math.max(1, input.durationMin || 1),
        }),
      })
        .then((data) => setQuote(data.quote ?? null))
        .catch(() => setQuote(null));
    }, 250);
    return () => clearTimeout(timer);
  }, [key]);

  return quote;
}
