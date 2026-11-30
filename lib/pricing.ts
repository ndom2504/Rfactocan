import { convertAmount, type MoneyCurrency } from "@/lib/currency";
import { coursePricingEngine } from "@/lib/course-pricing";
import { parcelPricingEngine } from "@/lib/parcel-pricing";
import { DEFAULT_PRICING, type PricingConfig } from "@/lib/pricing-config";
import type { QuoteBreakdown, QuoteInput } from "@/lib/quote";

function roundFare(amount: number, currency: MoneyCurrency) {
  if (currency === "XOF" || currency === "XAF") {
    return Math.max(0, Math.round(amount / 25) * 25);
  }
  return Math.max(0, Math.round(amount * 100) / 100);
}

function toLocal(cad: number, currency: MoneyCurrency) {
  return convertAmount(cad, "CAD", currency);
}

export function quoteWithConfig(
  input: QuoteInput,
  config: PricingConfig = DEFAULT_PRICING
): QuoteBreakdown | null {
  if (!Number.isFinite(input.distanceKm) || input.distanceKm <= 0) {
    return null;
  }
  const units = Math.max(1, input.units || 1);
  const currency = input.currency;

  if (input.kind === "course") {
    const raw = coursePricingEngine({
      distanceKm: input.distanceKm,
      seats: units,
      listedSeats: input.listedSeats,
      config,
    });
    const contribution = roundFare(toLocal(raw.contributionCad, currency), currency);
    const bookingFee = roundFare(toLocal(raw.bookingFeeCad, currency), currency);
    const rfactoFee = roundFare(toLocal(raw.commissionCad, currency), currency);
    const partnerEarns = roundFare(
      Math.max(0, contribution - rfactoFee),
      currency
    );
    const clientPays = roundFare(contribution + bookingFee, currency);
    const listedUnitPrice = roundFare(toLocal(raw.perSeatClientCad, currency), currency);
    const perSeatPartner = roundFare(
      toLocal(raw.perSeatPartnerCad, currency),
      currency
    );
    return {
      currency,
      clientPays,
      partnerEarns,
      rfactoFee,
      takeRate: raw.takeRate,
      listedUnitPrice,
      units: raw.seats,
      minApplied: false,
      contribution,
      bookingFee,
      extras: 0,
      category: "seat",
      distanceKm: input.distanceKm,
      listedSeats: raw.listedSeats,
      perSeatClient: listedUnitPrice,
      perSeatPartner,
    };
  }

  const raw = parcelPricingEngine({
    distanceKm: input.distanceKm,
    weightKg: units,
    config,
    extras: input.extras,
    categoryId: input.parcelCategory,
  });
  if (raw.blocked) return null;
  const contribution = roundFare(toLocal(raw.contributionCad, currency), currency);
  const extras = roundFare(toLocal(raw.extrasCad, currency), currency);
  const rfactoFee = roundFare(toLocal(raw.commissionCad, currency), currency);
  const partnerEarns = roundFare(Math.max(0, contribution - rfactoFee), currency);
  const clientPays = roundFare(contribution + extras, currency);
  return {
    currency,
    clientPays,
    partnerEarns,
    rfactoFee,
    takeRate: raw.takeRate,
    listedUnitPrice: clientPays,
    units,
    minApplied: false,
    contribution,
    bookingFee: 0,
    extras,
    category: raw.category.id,
    distanceKm: input.distanceKm,
  };
}
