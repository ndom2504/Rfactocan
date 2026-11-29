import type { MoneyCurrency } from "@/lib/currency";
import { DEFAULT_PRICING } from "@/lib/pricing-config";
import { quoteWithConfig } from "@/lib/pricing";
import { formatMoney } from "@/lib/utils";

export type QuoteKind = "colis" | "course";
export type QuoteCarrier = "particulier" | "commercial";
export type QuoteUrgency = "LOW" | "NORMAL" | "HIGH" | "URGENT";

export type QuoteInput = {
  kind: QuoteKind;
  carrierType: QuoteCarrier;
  transportType: string;
  fromCountry: string;
  toCountry: string;
  currency: MoneyCurrency;
  distanceKm: number;
  durationMin: number;
  units: number;
  urgency?: QuoteUrgency;
  listedSeats?: number;
  parcelCategory?: "small" | "medium" | "large";
  extras?: { pickup?: boolean; homeDelivery?: boolean; urgent?: boolean };
};

export type QuoteBreakdown = {
  currency: MoneyCurrency;
  clientPays: number;
  partnerEarns: number;
  rfactoFee: number;
  takeRate: number;
  listedUnitPrice: number;
  units: number;
  minApplied: boolean;
  contribution?: number;
  bookingFee?: number;
  extras?: number;
  category?: string;
  distanceKm?: number;
  listedSeats?: number;
  perSeatClient?: number;
  perSeatPartner?: number;
};

const MARKER = "[[RFACTO_QUOTE]]";

export function takeRateFor(kind: QuoteKind, _carrierType?: QuoteCarrier) {
  return kind === "course"
    ? DEFAULT_PRICING.course.rfactoShare
    : DEFAULT_PRICING.parcel.rfactoShare;
}

/** Local fallback using published defaults. Live quotes should use POST /api/quote. */
export function computeQuote(input: QuoteInput): QuoteBreakdown | null {
  return quoteWithConfig(input, DEFAULT_PRICING);
}

export function encodeNotesWithQuote(
  text: string | undefined,
  quote: QuoteBreakdown | null
): string | undefined {
  const rest = stripQuoteText(text);
  if (!quote) return rest || undefined;
  const block = [
    MARKER,
    `clientPays=${quote.clientPays}`,
    `partnerEarns=${quote.partnerEarns}`,
    `rfactoFee=${quote.rfactoFee}`,
    `takeRate=${quote.takeRate}`,
    `listedUnitPrice=${quote.listedUnitPrice}`,
    `currency=${quote.currency}`,
    `contribution=${quote.contribution ?? quote.clientPays}`,
    `bookingFee=${quote.bookingFee ?? 0}`,
    `extras=${quote.extras ?? 0}`,
    `category=${quote.category ?? ""}`,
    MARKER,
  ].join("\n");
  return rest ? `${block}\n${rest}` : block;
}

export function stripQuoteText(text: string | null | undefined): string {
  const raw = (text ?? "").trim();
  if (!raw) return "";
  const start = raw.indexOf(MARKER);
  if (start < 0) return raw;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return raw;
  const before = raw.slice(0, start).trim();
  const after = raw.slice(end + MARKER.length).trim();
  return [before, after].filter(Boolean).join("\n").trim();
}

export function parseQuoteFromText(
  text: string | null | undefined
): QuoteBreakdown | null {
  const raw = (text ?? "").trim();
  const start = raw.indexOf(MARKER);
  if (start < 0) return null;
  const afterStart = start + MARKER.length;
  const end = raw.indexOf(MARKER, afterStart);
  if (end < 0) return null;
  const map: Record<string, string> = {};
  for (const line of raw.slice(afterStart, end).split("\n")) {
    const i = line.indexOf("=");
    if (i > 0) map[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const clientPays = Number(map.clientPays);
  const partnerEarns = Number(map.partnerEarns);
  const rfactoFee = Number(map.rfactoFee);
  if (
    !Number.isFinite(clientPays) ||
    !Number.isFinite(partnerEarns) ||
    !Number.isFinite(rfactoFee)
  ) {
    return null;
  }
  return {
    currency: (map.currency as MoneyCurrency) || "CAD",
    clientPays,
    partnerEarns,
    rfactoFee,
    takeRate: Number(map.takeRate) || 0,
    listedUnitPrice: Number(map.listedUnitPrice) || clientPays,
    units: 1,
    minApplied: false,
    contribution: Number(map.contribution) || clientPays,
    bookingFee: Number(map.bookingFee) || 0,
    extras: Number(map.extras) || 0,
    category: map.category || undefined,
  };
}

/** Community listings: what the client pays for one seat, never driver net or Rfacto fee. */
export function publicClientPriceLabel(
  fare: QuoteBreakdown | null,
  opts?: { kind?: QuoteKind; seatsOffered?: number | null }
) {
  if (!fare) return null;
  const kind = opts?.kind ?? "colis";
  if (kind === "course") {
    const seats = Math.max(
      1,
      Math.round(opts?.seatsOffered || fare.listedSeats || fare.units || 1)
    );
    const listed = fare.listedUnitPrice || fare.perSeatClient || 0;
    const total = fare.clientPays;
    const listedIsTotal =
      seats > 1 && listed > 0 && Math.abs(listed - total) < 0.05;
    const perSeat = listed > 0 && !listedIsTotal ? listed : total / seats;
    return formatMoney(perSeat, fare.currency);
  }
  return formatMoney(fare.clientPays, fare.currency);
}
