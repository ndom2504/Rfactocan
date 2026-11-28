/** Booking statuses that count as an active negotiation / discussion. */
export const DISCUSSION_STATUSES = [
  "PROPOSED",
  "AWAITING_PAYMENT",
] as const;

export function effectivePricePerKg(booking: {
  offeredPricePerKg?: number | null;
  trip: { pricePerKgCad: number };
}) {
  if (
    booking.offeredPricePerKg != null &&
    Number.isFinite(booking.offeredPricePerKg) &&
    booking.offeredPricePerKg > 0
  ) {
    return booking.offeredPricePerKg;
  }
  return booking.trip.pricePerKgCad;
}

function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

function snapshotClientPays(raw?: string | null) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { clientPays?: unknown };
    const n = Number(parsed.clientPays);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/**
 * Amount the client actually pays (major units), not price × kg when the
 * chat offer was a total (0.50 CAD) rather than a per-kilo rate.
 */
export function agreedFareTotal(input: {
  lastOfferAmount?: number | null;
  offeredPricePerKg?: number | null;
  fareSnapshotJson?: string | null;
  weightKg: number;
  listedPricePerKg: number;
}) {
  if (
    input.lastOfferAmount != null &&
    Number.isFinite(input.lastOfferAmount) &&
    input.lastOfferAmount > 0
  ) {
    return roundMoney(input.lastOfferAmount);
  }
  const snap = snapshotClientPays(input.fareSnapshotJson);
  const units = Math.max(0.01, input.weightKg || 1);
  if (
    input.offeredPricePerKg != null &&
    Number.isFinite(input.offeredPricePerKg) &&
    input.offeredPricePerKg > 0
  ) {
    const product = input.offeredPricePerKg * units;
    if (
      snap != null &&
      Math.abs(snap - input.offeredPricePerKg) < 0.021 &&
      Math.abs(snap - product) > 0.05
    ) {
      return roundMoney(snap);
    }
    return roundMoney(product);
  }
  if (snap != null) return roundMoney(snap);
  return roundMoney(input.listedPricePerKg * units);
}

export function negotiationLabel(input: {
  priceNegotiable: boolean;
  discussionCount: number;
  locale?: "fr" | "en";
}) {
  const fr = (input.locale ?? "fr") === "fr";
  if (!input.priceNegotiable) {
    return fr ? "Prix fixe" : "Fixed price";
  }
  if (input.discussionCount <= 0) {
    return fr ? "Négociable" : "Negotiable";
  }
  const n = input.discussionCount;
  if (fr) {
    return n === 1
      ? "En négociation · 1 personne"
      : `En négociation · ${n} personnes`;
  }
  return n === 1
    ? "In negotiation · 1 person"
    : `In negotiation · ${n} people`;
}
