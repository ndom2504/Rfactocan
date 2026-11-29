import type { BookingStatus } from "@prisma/client";

export const TRACKING_LIVE_STATUSES = [
  "ACCEPTED",
  "HANDED_OVER",
  "IN_TRANSIT",
] as const satisfies BookingStatus[];

export const TRACKING_VIEW_STATUSES = [
  ...TRACKING_LIVE_STATUSES,
  "DELIVERED",
] as const satisfies BookingStatus[];

export function tripTrackingEventKey(
  tripId: string,
  type: string,
  bucket?: string
) {
  return bucket
    ? `trip:${tripId}:track:${type}:${bucket}`
    : `trip:${tripId}:track:${type}`;
}

export function trackingHref(tripId: string) {
  return `/trips/${tripId}/live`;
}

export function canDriverStartTracking(input: {
  isOwner: boolean;
  alreadyEnded: boolean;
  bookings: { requestId: string | null; status: string }[];
}) {
  if (!input.isOwner || input.alreadyEnded) return false;
  const live = input.bookings.filter((row) =>
    (TRACKING_LIVE_STATUSES as readonly string[]).includes(row.status)
  );
  if (!live.length) return false;
  const parcelOnly = live.every((row) => row.requestId);
  if (parcelOnly) {
    return live.some((row) =>
      ["HANDED_OVER", "IN_TRANSIT"].includes(row.status)
    );
  }
  return true;
}

export function canViewTripTracking(input: {
  userId: string;
  isAdmin: boolean;
  tripUserId: string;
  bookings: { senderId: string; status: string }[];
}) {
  if (input.isAdmin || input.userId === input.tripUserId) return true;
  return input.bookings.some(
    (row) =>
      row.senderId === input.userId &&
      (TRACKING_VIEW_STATUSES as readonly string[]).includes(row.status)
  );
}

export function etaDelayBucket(delayMin: number) {
  return String(Math.floor(delayMin / 15) * 15);
}

export const COURSE_MILESTONES = ["AT_PICKUP", "BOARDED"] as const;
export type CourseMilestone = (typeof COURSE_MILESTONES)[number];

export function isCourseMilestone(value: string): value is CourseMilestone {
  return (COURSE_MILESTONES as readonly string[]).includes(value);
}

/** Course: arrived at pickup, then passenger boarded. Colis: arrived at pickup only. */
export function canRecordMilestone(input: {
  isOwner: boolean;
  alreadyEnded: boolean;
  kind: "course" | "colis";
  milestone: CourseMilestone;
  existingTypes: string[];
}) {
  if (!input.isOwner || input.alreadyEnded) return false;
  if (input.milestone === "BOARDED" && input.kind !== "course") return false;
  if (input.existingTypes.includes(input.milestone)) return false;
  if (input.milestone === "BOARDED" && !input.existingTypes.includes("AT_PICKUP")) {
    return false;
  }
  return true;
}

export const PING_RETENTION_DAYS = 7;

/** Reject 0,0 / coarse / missing coords so a trip cannot start “en route” without GPS. */
export function isValidTrackingFix(input: {
  latitude?: number | null;
  longitude?: number | null;
  accuracyM?: number | null;
}) {
  const lat = input.latitude;
  const lng = input.longitude;
  if (lat == null || lng == null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (Math.abs(lat) < 1e-5 && Math.abs(lng) < 1e-5) return false;
  if (
    input.accuracyM != null &&
    Number.isFinite(input.accuracyM) &&
    input.accuracyM > 2000
  ) {
    return false;
  }
  return true;
}
