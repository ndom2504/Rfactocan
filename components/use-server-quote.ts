"use client";

import { useEffect, useState } from "react";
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
    const timer = window.setTimeout(() => {
      void fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { quote?: QuoteBreakdown } | null) => {
          setQuote(data?.quote ?? null);
        })
        .catch(() => setQuote(null));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [key]);

  return quote;
}
