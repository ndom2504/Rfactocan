import type { BookingStatus } from "@prisma/client";

export const BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  PROPOSED: ["AWAITING_PAYMENT", "ACCEPTED", "REFUSED", "CANCELLED"],
  AWAITING_PAYMENT: ["ACCEPTED", "CANCELLED", "REFUSED"],
  ACCEPTED: ["HANDED_OVER", "CANCELLED"],
  HANDED_OVER: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["DELIVERED", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: [],
  REFUSED: [],
};

export function isAllowedBookingTransition(
  from: BookingStatus,
  to: BookingStatus
) {
  return (BOOKING_TRANSITIONS[from] ?? []).includes(to);
}

/** Course seats skip Stripe; parcel still goes AWAITING_PAYMENT when Stripe is on. */
export function resolvedAcceptStatus(input: {
  from: BookingStatus;
  requested: BookingStatus;
  stripeConfigured: boolean;
  isSeat: boolean;
}): BookingStatus {
  if (input.from === "PROPOSED" && input.requested === "ACCEPTED") {
    return input.stripeConfigured && !input.isSeat
      ? "AWAITING_PAYMENT"
      : "ACCEPTED";
  }
  return input.requested;
}

export function shouldNotifyPayout(paymentStatus: string | null | undefined) {
  return paymentStatus === "CAPTURED";
}
