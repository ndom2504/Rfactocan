import type { ParcelCategory, PricingConfig } from "@/lib/pricing-config";

export function parcelCategoryForKg(kg: number, config: PricingConfig): ParcelCategory | null {
  const weight = Math.max(0, kg);
  const sorted = [...config.parcel.categories].sort((a, b) => a.maxKg - b.maxKg);
  return sorted.find((c) => weight <= c.maxKg) ?? null;
}

export function parcelPricingEngine(input: {
  distanceKm: number;
  weightKg: number;
  config: PricingConfig;
  extras?: { pickup?: boolean; homeDelivery?: boolean; urgent?: boolean };
  categoryId?: ParcelCategory["id"];
}) {
  const category =
    (input.categoryId
      ? input.config.parcel.categories.find((c) => c.id === input.categoryId)
      : null) ?? parcelCategoryForKg(input.weightKg, input.config);
  if (!category) {
    return {
      blocked: true as const,
      reason: "weight_over_limit" as const,
      category: null,
    };
  }
  const km = Math.max(0, input.distanceKm);
  const transport = category.baseCad + km * category.perKmCad;
  const extrasCad =
    (input.extras?.pickup ? input.config.parcel.extrasCad.pickup : 0) +
    (input.extras?.homeDelivery ? input.config.parcel.extrasCad.homeDelivery : 0) +
    (input.extras?.urgent ? input.config.parcel.extrasCad.urgent : 0);
  const contribution = transport;
  return {
    blocked: false as const,
    category,
    transportCad: transport,
    extrasCad,
    contributionCad: contribution,
    commissionCad: contribution * input.config.parcel.rfactoShare,
    partnerCad: contribution * input.config.parcel.partnerShare,
    clientPaysCad: contribution + extrasCad,
    takeRate: input.config.parcel.rfactoShare,
  };
}
