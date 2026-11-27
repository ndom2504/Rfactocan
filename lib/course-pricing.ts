import { LISTING_CONFIRMED } from "@/lib/listing-card";
import type { PricingConfig } from "@/lib/pricing-config";

export function cadCents(amount: number) {
  return Math.round((Number(amount) + Number.EPSILON) * 100);
}

export function centsToCad(cents: number) {
  return Math.round(cents) / 100;
}

/** Progressive per-km contribution in CAD cents for one seat. */
export function courseContributionCents(
  distanceKm: number,
  config: PricingConfig
) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return 0;
  const km = distanceKm;
  let charged = 0;
  let prev = 0;
  let cents = 0;
  const bands = config.course.bands;
  for (let i = 0; i < bands.length; i++) {
    const band = bands[i]!;
    const ceiling = band.upToKm ?? Number.POSITIVE_INFINITY;
    const span = Math.max(0, Math.min(km, ceiling) - prev);
    cents += cadCents(span * band.perKm);
    charged += span;
    prev = ceiling;
    if (charged >= km) break;
  }
  return cents;
}

export function courseContributionCad(distanceKm: number, config: PricingConfig) {
  return centsToCad(courseContributionCents(distanceKm, config));
}

export function isCourseBillableStatus(status: string) {
  return (LISTING_CONFIRMED as readonly string[]).includes(status);
}

export function billableSeatCount(
  bookings: Array<{ status: string; seatsCount?: number | null }>
) {
  let n = 0;
  for (const row of bookings) {
    if (!isCourseBillableStatus(row.status)) continue;
    n += Math.max(0, Math.round(row.seatsCount ?? 1));
  }
  return n;
}

export function coursePricingEngine(input: {
  distanceKm: number;
  seats: number;
  listedSeats?: number;
  config: PricingConfig;
}) {
  const maxSeats = input.config.course.maxSeats;
  const listed = Math.min(
    maxSeats,
    Math.max(0, Math.round(input.listedSeats ?? input.seats ?? 0))
  );
  const requested = Math.min(maxSeats, Math.max(0, Math.round(input.seats || 0)));
  const seats = Math.min(requested, listed);
  const perSeatCents = courseContributionCents(input.distanceKm, input.config);
  const contributionCents = perSeatCents * seats;
  const bookingFeeCents = cadCents(input.config.course.bookingFeeCad) * seats;
  let commissionCents = Math.round(
    contributionCents * input.config.course.rfactoShare
  );
  let partnerCents = contributionCents - commissionCents;
  const capPerSeat = input.config.course.maxDriverEarnsCadPerSeat;
  if (capPerSeat != null && Number.isFinite(capPerSeat) && capPerSeat > 0) {
    const capCents = cadCents(capPerSeat) * seats;
    if (partnerCents > capCents) {
      partnerCents = capCents;
      commissionCents = Math.max(0, contributionCents - partnerCents);
    }
  }
  const clientCents = contributionCents + bookingFeeCents;
  const perSeatClientCents =
    seats > 0 ? Math.round(clientCents / seats) : perSeatCents;
  const perSeatPartnerCents =
    seats > 0 ? Math.round(partnerCents / seats) : Math.round(
      perSeatCents * input.config.course.partnerShare
    );

  return {
    seats,
    listedSeats: listed,
    perSeatContributionCad: centsToCad(perSeatCents),
    perSeatClientCad: centsToCad(perSeatClientCents),
    perSeatPartnerCad: centsToCad(perSeatPartnerCents),
    contributionCad: centsToCad(contributionCents),
    bookingFeeCad: centsToCad(bookingFeeCents),
    commissionCad: centsToCad(commissionCents),
    partnerCad: centsToCad(partnerCents),
    clientPaysCad: centsToCad(clientCents),
    takeRate: input.config.course.rfactoShare,
  };
}
