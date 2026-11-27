import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BOOKING_TRANSITIONS,
  isAllowedBookingTransition,
  resolvedAcceptStatus,
  shouldNotifyPayout,
} from "./booking-transitions";

describe("booking status transitions", () => {
  it("allows the live course/colis path", () => {
    assert.equal(isAllowedBookingTransition("PROPOSED", "ACCEPTED"), true);
    assert.equal(isAllowedBookingTransition("PROPOSED", "AWAITING_PAYMENT"), true);
    assert.equal(isAllowedBookingTransition("ACCEPTED", "HANDED_OVER"), true);
    assert.equal(isAllowedBookingTransition("HANDED_OVER", "IN_TRANSIT"), true);
    assert.equal(isAllowedBookingTransition("IN_TRANSIT", "DELIVERED"), true);
    assert.equal(isAllowedBookingTransition("PROPOSED", "CANCELLED"), true);
  });

  it("blocks jumps and edits after a terminal status", () => {
    assert.equal(isAllowedBookingTransition("PROPOSED", "DELIVERED"), false);
    assert.equal(isAllowedBookingTransition("DELIVERED", "CANCELLED"), false);
    assert.equal(isAllowedBookingTransition("CANCELLED", "ACCEPTED"), false);
    assert.equal(isAllowedBookingTransition("REFUSED", "PROPOSED"), false);
  });

  it("keeps every status keyed", () => {
    const keys = Object.keys(BOOKING_TRANSITIONS);
    assert.deepEqual(
      keys.sort(),
      [
        "ACCEPTED",
        "AWAITING_PAYMENT",
        "CANCELLED",
        "DELIVERED",
        "HANDED_OVER",
        "IN_TRANSIT",
        "PROPOSED",
        "REFUSED",
      ]
    );
  });
});

describe("resolvedAcceptStatus", () => {
  it("accepts course seats without Stripe capture", () => {
    assert.equal(
      resolvedAcceptStatus({
        from: "PROPOSED",
        requested: "ACCEPTED",
        stripeConfigured: true,
        isSeat: true,
      }),
      "ACCEPTED"
    );
  });

  it("holds parcel funds when Stripe is configured", () => {
    assert.equal(
      resolvedAcceptStatus({
        from: "PROPOSED",
        requested: "ACCEPTED",
        stripeConfigured: true,
        isSeat: false,
      }),
      "AWAITING_PAYMENT"
    );
  });
});

describe("payout notify", () => {
  it("skips unless payment is captured", () => {
    assert.equal(shouldNotifyPayout("AUTHORIZED"), false);
    assert.equal(shouldNotifyPayout(null), false);
    assert.equal(shouldNotifyPayout("CAPTURED"), true);
  });
});
