import { parcelCategoryForKg } from "@/lib/parcel-pricing";
import { DEFAULT_PRICING, type ParcelCategoryId } from "@/lib/pricing-config";

export const LISTING_CONFIRMED = [
  "ACCEPTED",
  "HANDED_OVER",
  "IN_TRANSIT",
  "DELIVERED",
] as const;

export const LISTING_PENDING = ["PROPOSED", "AWAITING_PAYMENT"] as const;

export type ListingGuest = {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  pending: boolean;
};

export type ListingCard = {
  resource: "trip" | "parcel";
  resourceId: string;
  kind: "course" | "colis";
  status: "published" | "full" | "available" | "requested";
  distanceKm: number | null;
  durationMin: number | null;
  departAt: string | null;
  seatsOffered: number | null;
  seatsConfirmed: number;
  seatsPending: number;
  capacityKg: number | null;
  parcelCategory: ParcelCategoryId | null;
  priceLabel: string | null;
  vehicleLabel: string | null;
  guests: ListingGuest[];
};

export function listingSeatsLeft(
  listing: Pick<ListingCard, "kind" | "seatsOffered" | "seatsConfirmed">
) {
  if (listing.kind !== "course" || listing.seatsOffered == null) return null;
  return Math.max(0, listing.seatsOffered - listing.seatsConfirmed);
}

/** 95 → "1 h 35 min", matching the Course card. */
export function formatDriveDuration(min: number | null | undefined) {
  if (min == null || !Number.isFinite(min) || min <= 0) return null;
  const total = Math.max(1, Math.round(min));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export function parcelCategoryFromKg(kg: number): ParcelCategoryId | null {
  return parcelCategoryForKg(kg, DEFAULT_PRICING)?.id ?? null;
}

export function parcelCategoryLabelKey(
  id: ParcelCategoryId | null | undefined
):
  | "listing_cat_small"
  | "listing_cat_medium"
  | "listing_cat_large"
  | "listing_cat_xl"
  | "listing_cat_heavy"
  | "listing_cat_bulk"
  | "listing_cat_pallet"
  | "listing_cat_freight"
  | null {
  if (!id) return null;
  return `listing_cat_${id}` as
    | "listing_cat_small"
    | "listing_cat_medium"
    | "listing_cat_large"
    | "listing_cat_xl"
    | "listing_cat_heavy"
    | "listing_cat_bulk"
    | "listing_cat_pallet"
    | "listing_cat_freight";
}

export function listingGuests(
  bookings: Array<{
    status: string;
    person: { id: string; displayName: string; avatarUrl: string | null } | null;
  }>,
  avatarUrl: (url: string | null) => string | null
): ListingGuest[] {
  const confirmed: ListingGuest[] = [];
  const pending: ListingGuest[] = [];
  const seen = new Set<string>();
  for (const row of bookings) {
    const person = row.person;
    if (!person || seen.has(person.id)) continue;
    seen.add(person.id);
    const pendingRow = (LISTING_PENDING as readonly string[]).includes(row.status);
    const guest: ListingGuest = {
      id: person.id,
      displayName: person.displayName,
      avatarUrl: avatarUrl(person.avatarUrl),
      pending: pendingRow,
    };
    if ((LISTING_CONFIRMED as readonly string[]).includes(row.status)) {
      confirmed.push({ ...guest, pending: false });
    } else if (pendingRow) {
      pending.push(guest);
    }
  }
  return [...confirmed, ...pending];
}

export function buildTripListing(input: {
  id: string;
  resource?: "trip" | "parcel";
  kind: "course" | "colis";
  weightKg: number;
  departAt: Date;
  distanceKm: number | null;
  durationMin: number | null;
  priceLabel: string | null;
  vehicleLabel?: string | null;
  guests: ListingGuest[];
}): ListingCard {
  const confirmed = input.guests.filter((g) => !g.pending).length;
  const pending = input.guests.filter((g) => g.pending).length;
  if (input.kind === "course") {
    const offered = Math.max(1, Math.round(Number(input.weightKg)) || 1);
    const remaining = Math.max(0, offered - confirmed);
    return {
      resource: input.resource ?? "trip",
      resourceId: input.id,
      kind: "course",
      status: remaining <= 0 ? "full" : "published",
      distanceKm: input.distanceKm,
      durationMin: input.durationMin,
      departAt: input.departAt.toISOString(),
      seatsOffered: offered,
      seatsConfirmed: confirmed,
      seatsPending: pending,
      capacityKg: null,
      parcelCategory: null,
      priceLabel: input.priceLabel,
      vehicleLabel: input.vehicleLabel ?? null,
      guests: input.guests,
    };
  }
  return {
    resource: input.resource ?? "trip",
    resourceId: input.id,
    kind: "colis",
    status: pending + confirmed > 0 ? "requested" : "available",
    distanceKm: input.distanceKm,
    durationMin: input.durationMin,
    departAt: input.departAt.toISOString(),
    seatsOffered: null,
    seatsConfirmed: confirmed,
    seatsPending: pending,
    capacityKg: input.weightKg,
    parcelCategory: parcelCategoryFromKg(input.weightKg),
    priceLabel: input.priceLabel,
    vehicleLabel: input.vehicleLabel ?? null,
    guests: input.guests,
  };
}
