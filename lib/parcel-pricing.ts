import type {
  ParcelCategory,
  ParcelFormula,
  PricingConfig,
} from "@/lib/pricing-config";

export function parcelCategoryForKg(
  kg: number,
  config: PricingConfig
): ParcelCategory | null {
  const weight = Math.max(0, kg);
  const sorted = [...config.parcel.categories].sort((a, b) => a.maxKg - b.maxKg);
  return sorted.find((c) => weight <= c.maxKg) ?? null;
}

/** CAD = H + A·kg^α + R·km·(1 + kg/M) */
export function parcelTransportCad(
  distanceKm: number,
  weightKg: number,
  formula: ParcelFormula
): number {
  const km = Math.max(0, distanceKm);
  const kg = Math.max(0.5, weightKg);
  const handling = formula.handlingCad;
  const weight = formula.weightCoeff * kg ** formula.weightExp;
  const distance = formula.perKmCad * km * (1 + kg / formula.massKmKg);
  return handling + weight + distance;
}

export function parcelPricingEngine(input: {
  distanceKm: number;
  weightKg: number;
  config: PricingConfig;
  extras?: { pickup?: boolean; homeDelivery?: boolean; urgent?: boolean };
  categoryId?: ParcelCategory["id"];
}) {
  const maxKg = input.config.parcel.formula.maxKg;
  if (
    !Number.isFinite(input.weightKg) ||
    input.weightKg <= 0 ||
    input.weightKg > maxKg
  ) {
    return {
      blocked: true as const,
      reason: "weight_over_limit" as const,
      category: null,
    };
  }
  const category = parcelCategoryForKg(input.weightKg, input.config);
  if (!category) {
    return {
      blocked: true as const,
      reason: "weight_over_limit" as const,
      category: null,
    };
  }
  const transport = parcelTransportCad(
    input.distanceKm,
    input.weightKg,
    input.config.parcel.formula
  );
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
