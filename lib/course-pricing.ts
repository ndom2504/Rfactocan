import type { PricingConfig } from "@/lib/pricing-config";

/** Progressive per-km contribution in CAD for one seat. */
export function courseContributionCad(distanceKm: number, config: PricingConfig) {
  const km = Math.max(0, distanceKm);
  let charged = 0;
  let prev = 0;
  let total = 0;
  const bands = config.course.bands;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    const ceiling = band.upToKm ?? Number.POSITIVE_INFINITY;
    const span = Math.max(0, Math.min(km, ceiling) - prev);
    total += span * band.perKm;
    charged += span;
    prev = ceiling;
    if (charged >= km) break;
  }
  return total;
}

export function coursePricingEngine(input: {
  distanceKm: number;
  seats: number;
  listedSeats?: number;
  config: PricingConfig;
}) {
  const seats = Math.min(
    input.config.course.maxSeats,
    Math.max(1, Math.round(input.seats || 1))
  );
  const listed = Math.min(
    input.config.course.maxSeats,
    Math.max(1, Math.round(input.listedSeats ?? seats))
  );
  const perSeat = courseContributionCad(input.distanceKm, input.config);
  const cappedSeats = Math.min(seats, listed);
  const contribution = perSeat * cappedSeats;
  const bookingFee = input.config.course.bookingFeeCad * cappedSeats;
  const commission = contribution * input.config.course.rfactoShare;
  const partner = contribution * input.config.course.partnerShare;
  return {
    seats: cappedSeats,
    listedSeats: listed,
    perSeatContributionCad: perSeat,
    contributionCad: contribution,
    bookingFeeCad: bookingFee,
    commissionCad: commission,
    partnerCad: partner,
    clientPaysCad: contribution + bookingFee,
    takeRate: input.config.course.rfactoShare,
  };
}
