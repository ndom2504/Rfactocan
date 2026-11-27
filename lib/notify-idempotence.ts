export function isPrismaUniqueConflict(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: string }).code === "P2002"
  );
}

export function bookingEventKey(
  bookingId: string,
  event: string,
  audience?: string
) {
  return audience
    ? `booking:${bookingId}:${event}:${audience}`
    : `booking:${bookingId}:${event}`;
}

export function corridorEventKey(
  kind: "trip" | "parcel",
  listingId: string,
  userId: string
) {
  return `corridor:${kind}:${listingId}:user:${userId}`;
}
