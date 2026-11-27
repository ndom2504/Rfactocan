export const SEAT_HOLDING_STATUSES = [
  "PROPOSED",
  "AWAITING_PAYMENT",
  "ACCEPTED",
  "HANDED_OVER",
  "IN_TRANSIT",
  "DELIVERED",
] as const;

export type BookingLaneInput = {
  requestId?: string | null;
  seatsCount?: number | null;
  fareSnapshotJson?: string | null;
  request?: {
    fromCity?: string;
    toCity?: string;
    fromCountry?: string;
    toCountry?: string;
    weightKg?: number;
    description?: string | null;
    photosJson?: string | null;
    status?: string;
  } | null;
  trip: {
    fromCity?: string;
    toCity?: string;
    fromCountry?: string;
    toCountry?: string;
    weightKg?: number;
  };
};

export function isSeatBooking(booking: { requestId?: string | null }) {
  return !booking.requestId;
}

export function offeredSeats(weightKg: number) {
  return Math.max(1, Math.round(weightKg) || 1);
}

export function bookingLane(booking: BookingLaneInput) {
  const request = booking.request;
  const seat = !booking.requestId;
  return {
    fromCity: request?.fromCity ?? booking.trip.fromCity ?? "",
    toCity: request?.toCity ?? booking.trip.toCity ?? "",
    fromCountry: request?.fromCountry ?? booking.trip.fromCountry ?? "",
    toCountry: request?.toCountry ?? booking.trip.toCountry ?? "",
    weightKg: request?.weightKg ?? booking.seatsCount ?? 1,
    description: request?.description ?? "",
    photosJson: request?.photosJson ?? "[]",
    status: request?.status ?? "OPEN",
    isSeat: seat,
    seatsCount: booking.seatsCount ?? 1,
  };
}

export function syntheticRequest(booking: BookingLaneInput) {
  const lane = bookingLane(booking);
  return {
    fromCity: lane.fromCity,
    toCity: lane.toCity,
    fromCountry: lane.fromCountry,
    toCountry: lane.toCountry,
    weightKg: lane.weightKg,
    description: lane.description,
    photosJson: lane.photosJson,
    photos: JSON.parse(lane.photosJson || "[]") as string[],
    status: lane.status,
  };
}

export function fareSnapshotFromJson(raw: string | null | undefined) {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}
