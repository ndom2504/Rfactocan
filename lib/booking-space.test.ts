import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyBookingStatus,
  classifyNotificationType,
  classifyTripStatus,
  notificationMatchesFilter,
  partnerEarnsFromSnapshot,
  sumPartnerEarns,
} from "./booking-space";

describe("classifyBookingStatus", () => {
  it("buckets booking statuses", () => {
    assert.equal(classifyBookingStatus("PROPOSED"), "pending");
    assert.equal(classifyBookingStatus("AWAITING_PAYMENT"), "pending");
    assert.equal(classifyBookingStatus("IN_TRANSIT"), "active");
    assert.equal(classifyBookingStatus("ACCEPTED"), "confirmed");
    assert.equal(classifyBookingStatus("DELIVERED"), "confirmed");
    assert.equal(classifyBookingStatus("CANCELLED"), "cancelled");
  });
});

describe("classifyTripStatus", () => {
  it("uses pending count before open status", () => {
    assert.equal(
      classifyTripStatus({ status: "OPEN", pendingCount: 2 }),
      "pending"
    );
    assert.equal(
      classifyTripStatus({ status: "OPEN", pendingCount: 0 }),
      "active"
    );
    assert.equal(classifyTripStatus({ status: "COMPLETED" }), "confirmed");
    assert.equal(
      classifyTripStatus({ status: "OPEN", archivedAt: new Date() }),
      "cancelled"
    );
  });
});

describe("partnerEarns", () => {
  it("sums snapshots without inventing amounts", () => {
    assert.equal(partnerEarnsFromSnapshot(null), null);
    assert.deepEqual(
      sumPartnerEarns([
        JSON.stringify({ partnerEarns: 60.5, currency: "CAD" }),
        JSON.stringify({ partnerEarns: 10, currency: "CAD" }),
        JSON.stringify({ partnerEarns: 5, currency: "USD" }),
        "{}",
      ]),
      [
        { currency: "CAD", partnerEarns: 70.5 },
        { currency: "USD", partnerEarns: 5 },
      ]
    );
  });
});

describe("notifications", () => {
  it("maps listing and booking events", () => {
    assert.equal(classifyNotificationType("corridor_trip_published"), "pending");
    assert.equal(classifyNotificationType("payout_released"), "revenue");
    assert.equal(classifyNotificationType("booking_cancelled"), "cancelled");
    assert.equal(
      notificationMatchesFilter({ type: "in_transit", readAt: null }, "unread"),
      true
    );
    assert.equal(
      notificationMatchesFilter({ type: "in_transit", readAt: new Date() }, "unread"),
      false
    );
  });
});
