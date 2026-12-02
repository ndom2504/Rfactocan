import { isUserOnline } from "@/lib/presence";

/** Heartbeat is 45s; same window as chat presence. Expired Until is not live. */
export const AVAILABILITY_TTL_MS = 2 * 60 * 1000;

/** GPS used for geo dispatch waves only — not for corridor listing match. */
export const GEO_LOCATION_FRESH_MS = 2 * 60 * 1000;

export type AvailabilityLane = "course" | "colis";

export function isLaneOptedIn(until?: Date | string | null) {
  return until != null && until !== "";
}

export function isLaneAvailable(
  until?: Date | string | null,
  nowMs = Date.now()
) {
  if (!isLaneOptedIn(until)) return false;
  const t = new Date(until as Date | string).getTime();
  if (Number.isNaN(t)) return false;
  return t > nowMs;
}

export function nextAvailabilityUntil(nowMs = Date.now()) {
  return new Date(nowMs + AVAILABILITY_TTL_MS);
}

export function untilAfterToggle(on: boolean, nowMs = Date.now()) {
  return on ? nextAvailabilityUntil(nowMs) : null;
}

export function refreshedUntil(
  current?: Date | string | null,
  nowMs = Date.now()
) {
  if (!isLaneOptedIn(current)) return null;
  return nextAvailabilityUntil(nowMs);
}

export function isLocationFreshForGeo(
  lastLocationAt?: Date | string | null,
  nowMs = Date.now()
) {
  if (!lastLocationAt) return false;
  const t = new Date(lastLocationAt).getTime();
  if (Number.isNaN(t)) return false;
  return nowMs - t <= GEO_LOCATION_FRESH_MS;
}

export function serializeAvailability(input: {
  courseAvailableUntil?: Date | string | null;
  colisAvailableUntil?: Date | string | null;
  lastSeenAt?: Date | string | null;
  lastLat?: number | null;
  lastLng?: number | null;
  lastLocationAt?: Date | string | null;
}) {
  const nowMs = Date.now();
  return {
    courseOptedIn: isLaneOptedIn(input.courseAvailableUntil),
    colisOptedIn: isLaneOptedIn(input.colisAvailableUntil),
    courseAvailable: isLaneAvailable(input.courseAvailableUntil, nowMs),
    colisAvailable: isLaneAvailable(input.colisAvailableUntil, nowMs),
    courseAvailableUntil: input.courseAvailableUntil
      ? new Date(input.courseAvailableUntil).toISOString()
      : null,
    colisAvailableUntil: input.colisAvailableUntil
      ? new Date(input.colisAvailableUntil).toISOString()
      : null,
    online: isUserOnline(input.lastSeenAt),
    lastSeenAt: input.lastSeenAt
      ? new Date(input.lastSeenAt).toISOString()
      : null,
    lastLocationAt: input.lastLocationAt
      ? new Date(input.lastLocationAt).toISOString()
      : null,
    locationFresh: isLocationFreshForGeo(input.lastLocationAt, nowMs),
    hasCoordinates:
      Number.isFinite(input.lastLat) && Number.isFinite(input.lastLng),
  };
}
