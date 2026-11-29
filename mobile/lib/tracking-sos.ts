export const SOS_CATEGORIES = [
  "ACCIDENT",
  "BREAKDOWN",
  "SAFETY",
  "BEHAVIOR",
  "MEDICAL",
  "OTHER",
] as const;

export type SosCategory = (typeof SOS_CATEGORIES)[number];

const DISPUTE_REASON: Record<SosCategory, string> = {
  ACCIDENT: "OTHER",
  BREAKDOWN: "OTHER",
  SAFETY: "BEHAVIOR",
  BEHAVIOR: "BEHAVIOR",
  MEDICAL: "OTHER",
  OTHER: "OTHER",
};

export function isSosCategory(value: string): value is SosCategory {
  return (SOS_CATEGORIES as readonly string[]).includes(value);
}

export function sosToDisputeReason(category: SosCategory) {
  return DISPUTE_REASON[category];
}

/** Canada / North America — shown as a manual dial, never auto-called. */
export function emergencyDialHref() {
  return "tel:911";
}

export function formatSosDetails(input: {
  category: SosCategory;
  details: string;
  tripId: string;
  latitude?: number | null;
  longitude?: number | null;
}) {
  const gps =
    input.latitude != null &&
    input.longitude != null &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude)
      ? `GPS: ${input.latitude.toFixed(5)}, ${input.longitude.toFixed(5)}`
      : "GPS: indisponible";
  return [
    `[SOS ${input.category}]`,
    `Trajet: ${input.tripId}`,
    gps,
    input.details.trim(),
  ].join("\n");
}

export function pickSosBookingId(input: {
  userId: string;
  tripUserId: string;
  bookings: { id: string; senderId: string; status: string }[];
}) {
  const live = ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT", "DELIVERED"];
  const mine = input.bookings.filter(
    (row) =>
      live.includes(row.status) &&
      (row.senderId === input.userId || input.userId === input.tripUserId)
  );
  if (input.userId === input.tripUserId) return mine[0]?.id ?? null;
  return mine.find((row) => row.senderId === input.userId)?.id ?? null;
}
