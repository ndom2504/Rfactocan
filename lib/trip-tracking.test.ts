import assert from "node:assert/strict";
import test from "node:test";
import {
  canDriverStartTracking,
  canRecordMilestone,
  canViewTripTracking,
  PING_RETENTION_DAYS,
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

test("stranger cannot start tracking", () => {
  assert.equal(
    canDriverStartTracking({
      isOwner: false,
      alreadyEnded: false,
      bookings: [{ requestId: null, status: "ACCEPTED" }],
    }),
    false
  );
});

test("ended session cannot restart", () => {
  assert.equal(
    canDriverStartTracking({
      isOwner: true,
      alreadyEnded: true,
      bookings: [{ requestId: null, status: "ACCEPTED" }],
    }),
    false
  );
});

test("proposed booking cannot be viewed by passenger", () => {
  assert.equal(
    canViewTripTracking({
      userId: "p1",
      isAdmin: false,
      tripUserId: "d1",
      bookings: [{ senderId: "p1", status: "PROPOSED" }],
    }),
    false
  );
});

test("course milestones: pickup then boarded", () => {
  assert.equal(
    canRecordMilestone({
      isOwner: true,
      alreadyEnded: false,
      kind: "course",
      milestone: "AT_PICKUP",
      existingTypes: [],
    }),
    true
  );
  assert.equal(
    canRecordMilestone({
      isOwner: true,
      alreadyEnded: false,
      kind: "course",
      milestone: "BOARDED",
      existingTypes: [],
    }),
    false
  );
  assert.equal(
    canRecordMilestone({
      isOwner: true,
      alreadyEnded: false,
      kind: "course",
      milestone: "BOARDED",
      existingTypes: ["AT_PICKUP"],
    }),
    true
  );
  assert.equal(
    canRecordMilestone({
      isOwner: true,
      alreadyEnded: false,
      kind: "colis",
      milestone: "BOARDED",
      existingTypes: ["AT_PICKUP"],
    }),
    false
  );
});

test("colis can mark arrived at pickup but not boarded", () => {
  assert.equal(
    canRecordMilestone({
      isOwner: true,
      alreadyEnded: false,
      kind: "colis",
      milestone: "AT_PICKUP",
      existingTypes: [],
    }),
    true
  );
});

test("ping retention is seven days", () => {
  assert.equal(PING_RETENTION_DAYS, 7);
});

test("course and colis stay split: mixed live trip can start", () => {
  assert.equal(
    canDriverStartTracking({
      isOwner: true,
      alreadyEnded: false,
      bookings: [
        { requestId: null, status: "ACCEPTED" },
        { requestId: "req1", status: "ACCEPTED" },
      ],
    }),
    true
  );
});
