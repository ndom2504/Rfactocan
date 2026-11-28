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
