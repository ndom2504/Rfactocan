export type CommunityKind = "BUSINESS" | "OPPORTUNITY" | "COMMUNITY";
export type CommunityFilter = "" | "PARCEL" | "RIDE" | "PEOPLE";

export type CommunityAttachment = {
  url: string;
  name: string;
  contentType: string;
  size: number;
};

export type CommunityAuthor = {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  country?: string | null;
  verified?: boolean;
  bio?: string | null;
  connectionCount?: number;
  connectedByMe?: boolean;
  ratingAvg?: number;
  ratingCount?: number;
};

export type ListingGuest = {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  pending?: boolean;
};

export type ListingCard = {
  resource: "trip" | "parcel";
  resourceId: string;
  kind: "course" | "colis";
  status: "published" | "full" | "available" | "requested";
  distanceKm?: number | null;
  durationMin?: number | null;
  departAt?: string | null;
  seatsOffered?: number | null;
  seatsConfirmed?: number;
  seatsPending?: number;
  capacityKg?: number | null;
  parcelCategory?:
    | "small"
    | "medium"
    | "large"
    | "xl"
    | "heavy"
    | "bulk"
    | "pallet"
    | "freight"
    | null;
  priceLabel?: string | null;
  vehicleLabel?: string | null;
  guests?: ListingGuest[];
};

export type CommunityPost = {
  id: string;
  kind: string;
  title?: string | null;
  body: string;
  fromCity?: string | null;
  toCity?: string | null;
  attachments?: CommunityAttachment[];
  createdAt: string;
  href?: string | null;
  source?: string;
  commentCount?: number;
  viewCount?: number;
  isOwner?: boolean;
  author?: CommunityAuthor;
  listing?: ListingCard | null;
};

export const KIND_LABELS: Record<string, string> = {
  ANNOUNCE: "Annonces",
  TRIP: "Voyages",
  PARCEL: "Colis",
  RIDE: "Course",
  PEOPLE: "Personnes",
  SERVICE: "Services",
  PRODUCT: "Produits",
  GIFT: "Dons",
  BUSINESS: "Communiqué",
  OPPORTUNITY: "Événement",
  COMMUNITY: "Annonce",
};

export const PUBLISH_KINDS: { id: CommunityKind; label: string }[] = [
  { id: "COMMUNITY", label: "Annonce" },
  { id: "OPPORTUNITY", label: "Événement" },
  { id: "BUSINESS", label: "Communiqué" },
];

export const FILTERS: { id: CommunityFilter; label: string }[] = [
  { id: "", label: "Tout" },
  { id: "PARCEL", label: "Colis" },
  { id: "RIDE", label: "Course" },
  { id: "PEOPLE", label: "Personnes" },
];

export function listingSeatsLeft(listing: ListingCard) {
  if (listing.kind !== "course" || listing.seatsOffered == null) return null;
  return Math.max(0, listing.seatsOffered - (listing.seatsConfirmed ?? 0));
}

export function formatDriveDuration(min: number | null | undefined) {
  if (min == null || !Number.isFinite(min) || min <= 0) return null;
  const total = Math.max(1, Math.round(min));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export function isNativeCommunityPostId(id: string) {
  return !id.includes(":");
}

export function attachmentIsImage(att: {
  url: string;
  contentType?: string;
  name?: string;
}) {
  const type = (att.contentType || "").toLowerCase().split(";")[0]?.trim() ?? "";
  if (type.startsWith("video/") || type.startsWith("audio/") || type === "application/pdf") {
    return false;
  }
  if (type.startsWith("image/")) return true;
  const hay = `${att.url} ${att.name || ""}`.toLowerCase();
  return /\.(jpe?g|png|webp|gif)(\?|$)/i.test(hay);
}

export function attachmentIsVideo(att: {
  url: string;
  contentType?: string;
  name?: string;
}) {
  const type = (att.contentType || "").toLowerCase().split(";")[0]?.trim() ?? "";
  if (type.startsWith("video/")) return true;
  const hay = `${att.url} ${att.name || ""}`.toLowerCase();
  if (/\.(m4a|aac|mp3|ogg|wav)(\?|$)/i.test(hay)) return false;
  return /\.(mp4|webm|mov|m4v|3gp)(\?|$)/i.test(hay);
}

export function postMatchesQuery(post: CommunityPost, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    post.title,
    post.body,
    post.fromCity,
    post.toCity,
    post.author?.displayName,
    post.author?.bio,
    post.kind,
    KIND_LABELS[post.kind],
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return q.split(/\s+/).every((token) => token && hay.includes(token));
}
