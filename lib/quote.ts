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
  parcelCategory?: import("@/lib/pricing-config").ParcelCategoryId;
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
    `units=${quote.units}`,
    `listedSeats=${quote.listedSeats ?? quote.units}`,
    `perSeatClient=${quote.perSeatClient ?? quote.listedUnitPrice}`,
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
  let end = raw.indexOf(MARKER, afterStart);
  if (end < 0) {
    const trunc = raw.search(/\[\[RFACTO_Q(?!UOTE\]\])/i);
    end = trunc > start ? trunc : raw.length;
  }
  const before = raw.slice(0, start).trim();
  const after =
    end >= raw.length ? "" : raw.slice(end).replace(/^\[\[RFACTO_[^\]]*\]?\]?/, "").trim();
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
    units: Number(map.units) || Number(map.listedSeats) || 1,
    minApplied: false,
    listedSeats: Number(map.listedSeats) || Number(map.units) || undefined,
    perSeatClient: Number(map.perSeatClient) || undefined,
    contribution: Number(map.contribution) || clientPays,
    bookingFee: Number(map.bookingFee) || 0,
    extras: Number(map.extras) || 0,
    category: map.category || undefined,
  };
}

function positiveInt(...values: Array<number | null | undefined>) {
  const n = values
    .map((v) => Math.round(Number(v)))
    .filter((v) => Number.isFinite(v) && v > 0);
  return n.length ? Math.max(...n) : 1;
}

/** Client amount shown on Course (per seat) and Colis (whole trip) cards. */
export function publicClientPriceAmount(
  fare: QuoteBreakdown | null,
  opts?: { kind?: QuoteKind; seatsOffered?: number | null }
) {
  if (!fare) return null;
  const kind = opts?.kind ?? "colis";
  if (kind !== "course") return fare.clientPays;
  const seats = positiveInt(
    opts?.seatsOffered,
    fare.listedSeats,
    fare.units
  );
  const listed = Number(fare.perSeatClient || fare.listedUnitPrice || 0);
  const total = Number(fare.clientPays);
  if (listed > 0 && total > 0 && listed <= total * 0.8 + 0.05) {
    return listed;
  }
  return total / seats;
}

/** Community listings: what the client pays, never driver net or Rfacto fee. */
export function publicClientPriceLabel(
  fare: QuoteBreakdown | null,
  opts?: { kind?: QuoteKind; seatsOffered?: number | null }
) {
  const amount = publicClientPriceAmount(fare, opts);
  if (amount == null || !Number.isFinite(amount)) return null;
  return formatMoney(amount, fare!.currency);
}
