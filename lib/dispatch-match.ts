import { isLocationFreshForGeo } from "@/lib/availability";
import { sameCorridor } from "@/lib/listing-notify";

export const DISPATCH_WAVE_PLAN = [
  { wave: 1, radiusKm: 15, durationMs: 30_000 },
  { wave: 2, radiusKm: 40, durationMs: 60_000 },
  { wave: 3, radiusKm: 100, durationMs: 60_000 },
  { wave: 4, radiusKm: 0, durationMs: 120_000 },
] as const;

export const MAX_OFFERS_PER_WAVE = 40;

export type DispatchJobKind =
  | "COURSE_PASSENGER"
  | "COURSE_DRIVER"
  | "PARCEL_REQUEST"
  | "PARCEL_TRIP";

export type DispatchCorridor = {
  fromCountry: string;
  fromCity: string;
  toCountry: string;
  toCity: string;
};

export type DispatchListing = DispatchCorridor & {
  pickupLat?: number | null;
  pickupLng?: number | null;
  weightKg: number;
  departAt?: Date | null;
  desiredDate?: Date | null;
};

export type DispatchPeerListing = DispatchCorridor & {
  weightKg: number;
  departAt?: Date | null;
};

export type DispatchCandidate = {
  id: string;
  lastLat?: number | null;
  lastLng?: number | null;
  lastLocationAt?: Date | string | null;
  listings: DispatchPeerListing[];
};

export function waveRule(wave: number) {
  return (
    DISPATCH_WAVE_PLAN.find((row) => row.wave === wave) ??
    DISPATCH_WAVE_PLAN[DISPATCH_WAVE_PLAN.length - 1]
  );
}

export function nextWave(wave: number) {
  const i = DISPATCH_WAVE_PLAN.findIndex((row) => row.wave === wave);
  if (i < 0 || i >= DISPATCH_WAVE_PLAN.length - 1) return null;
  return DISPATCH_WAVE_PLAN[i + 1];
}

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

export function sameCity(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function pickupCityHit(
  listing: DispatchListing,
  candidate: DispatchCandidate
) {
  if (candidate.listings.length === 0) return false;
  return candidate.listings.some((row) =>
    sameCity(row.fromCity, listing.fromCity)
  );
}

function geoHit(
  listing: DispatchListing,
  candidate: DispatchCandidate,
  radiusKm: number,
  nowMs: number
) {
  if (radiusKm <= 0) return false;
  if (
    listing.pickupLat == null ||
    listing.pickupLng == null ||
    !Number.isFinite(candidate.lastLat) ||
    !Number.isFinite(candidate.lastLng)
  ) {
    return false;
  }
  if (!isLocationFreshForGeo(candidate.lastLocationAt, nowMs)) return false;
  return (
    haversineKm(
      listing.pickupLat,
      listing.pickupLng,
      candidate.lastLat as number,
      candidate.lastLng as number
    ) <= radiusKm
  );
}

function corridorHit(
  listing: DispatchListing,
  candidate: DispatchCandidate
) {
  return candidate.listings.some((row) => sameCorridor(listing, row));
}

/**
 * Waves 1–3: same pickup city (via a peer listing) or fresh GPS in the wave
 * radius. Idle users (no listing) only match on GPS. Wave 4: corridor / score,
 * still without reverse-corridor matches (sameCorridor).
 */
export function fitsDispatchWave(input: {
  listing: DispatchListing;
  candidate: DispatchCandidate;
  wave: number;
  /** Reserved: trips vs requests on the candidate (used by the engine). */
  candidateListingsAreTrips?: boolean;
  nowMs?: number;
}): boolean {
  const nowMs = input.nowMs ?? Date.now();
  const rule = waveRule(input.wave);
  const city = pickupCityHit(input.listing, input.candidate);
  const geo = geoHit(input.listing, input.candidate, rule.radiusKm, nowMs);
  if (input.wave <= 3) return city || geo;
  return corridorHit(input.listing, input.candidate) || city || geo;
}
