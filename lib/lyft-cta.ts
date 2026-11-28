/** Community / listing CTA: client books a ride, driver carries a parcel. */

export type ListingCta =
  | "manage"
  | "carry_parcel"
  | "book_seat"
  | "see";

export function communityListingCta(input: {
  isOwner?: boolean;
  listingKind?: string | null;
  feedKind?: string | null;
}): ListingCta {
  if (input.isOwner) return "manage";
  const kind = (input.listingKind || input.feedKind || "").toLowerCase();
  if (kind === "colis" || kind === "parcel") return "carry_parcel";
  if (kind === "course" || kind === "ride") return "book_seat";
  return "see";
}

export const LISTING_CTA_LABEL_FR: Record<ListingCta, string> = {
  manage: "Voir l’annonce",
  carry_parcel: "Transporter ce colis",
  book_seat: "Réserver une place",
  see: "Voir",
};
