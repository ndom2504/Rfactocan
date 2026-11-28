import assert from "node:assert/strict";
import test from "node:test";
import {
  canDriverStartTracking,
  canViewTripTracking,
  tripTrackingEventKey,
} from "./trip-tracking";

test("course can start after a confirmed seat", () => {
  assert.equal(
    canDriverStartTracking({
      isOwner: true,
      alreadyEnded: false,
      bookings: [{ requestId: null, status: "ACCEPTED" }],
    }),
    true
  );
});

test("parcel cannot start before handover", () => {
  assert.equal(
    canDriverStartTracking({
      isOwner: true,
      alreadyEnded: false,
      bookings: [{ requestId: "req1", status: "ACCEPTED" }],
    }),
    false
  );
  assert.equal(
    canDriverStartTracking({
      isOwner: true,
      alreadyEnded: false,
      bookings: [{ requestId: "req1", status: "HANDED_OVER" }],
    }),
    true
  );
});

test("passenger sees only their trip", () => {
  assert.equal(
    canViewTripTracking({
      userId: "p1",
      isAdmin: false,
      tripUserId: "d1",
      bookings: [{ senderId: "p1", status: "ACCEPTED" }],
    }),
    true
  );
  assert.equal(
    canViewTripTracking({
      userId: "stranger",
      isAdmin: false,
      tripUserId: "d1",
      bookings: [{ senderId: "p1", status: "ACCEPTED" }],
    }),
    false
  );
});

test("event keys are stable", () => {
  assert.equal(
    tripTrackingEventKey("t1", "DELAY_ETA", "15"),
    "trip:t1:track:DELAY_ETA:15"
  );
});
