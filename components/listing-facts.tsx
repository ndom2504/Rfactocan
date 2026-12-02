"use client";

import { useI18n } from "@/components/locale-provider";
import type { ListingCard } from "@/lib/listing-card";

const STATUS_KEY = {
  published: "listing_status_published",
  full: "listing_status_full",
  available: "listing_status_available",
  requested: "listing_status_requested",
} as const;

const CAT_KEY = {
  small: "listing_cat_small",
  medium: "listing_cat_medium",
  large: "listing_cat_large",
  xl: "listing_cat_xl",
  heavy: "listing_cat_heavy",
  bulk: "listing_cat_bulk",
  pallet: "listing_cat_pallet",
  freight: "listing_cat_freight",
} as const;

export function ListingFacts({ listing }: { listing: ListingCard }) {
  const { t } = useI18n();
  const bits: string[] = [t(STATUS_KEY[listing.status])];
  if (listing.distanceKm != null && listing.durationMin != null) {
    bits.push(
      t("listing_distance")
        .replace("{km}", String(listing.distanceKm))
        .replace("{min}", String(listing.durationMin))
    );
  }
  if (listing.kind === "course" && listing.seatsOffered != null) {
    bits.push(
      t("listing_seats")
        .replace("{confirmed}", String(listing.seatsConfirmed))
        .replace("{offered}", String(listing.seatsOffered))
    );
  }
  if (listing.kind === "colis") {
    if (listing.parcelCategory) bits.push(t(CAT_KEY[listing.parcelCategory]));
    if (listing.capacityKg != null) {
      bits.push(
        t("listing_capacity").replace("{kg}", String(listing.capacityKg))
      );
    }
  }
  if (listing.priceLabel) bits.push(listing.priceLabel);
  return (
    <p className="mt-2 text-center text-xs text-[var(--muted)]">
      {bits.join(" · ")}
    </p>
  );
}
