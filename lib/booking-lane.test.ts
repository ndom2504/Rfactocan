import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bookingLane,
  offeredSeats,
  syntheticRequest,
} from "./booking-lane";

describe("offeredSeats", () => {
  it("rounds trip weight as seat count", () => {
    assert.equal(offeredSeats(3), 3);
    assert.equal(offeredSeats(3.6), 4);
    assert.equal(offeredSeats(0), 1);
  });
});

describe("bookingLane", () => {
  const trip = {
    fromCity: "Québec",
    toCity: "Montréal",
    fromCountry: "CA",
    toCountry: "CA",
    weightKg: 4,
  };

  it("uses the parcel request when present", () => {
    const lane = bookingLane({
      requestId: "r1",
      trip,
      request: {
        fromCity: "Laval",
        toCity: "Ottawa",
        fromCountry: "CA",
        toCountry: "CA",
        weightKg: 8,
        description: "colis",
      },
    });
    assert.equal(lane.fromCity, "Laval");
    assert.equal(lane.isSeat, false);
    assert.equal(lane.weightKg, 8);
  });

  it("falls back to the trip for a seat booking", () => {
    const lane = bookingLane({
      requestId: null,
      seatsCount: 2,
      trip,
      request: null,
    });
    assert.equal(lane.fromCity, "Québec");
    assert.equal(lane.toCity, "Montréal");
    assert.equal(lane.isSeat, true);
    assert.equal(lane.weightKg, 2);
    assert.deepEqual(
      syntheticRequest({
        requestId: null,
        seatsCount: 2,
        trip,
        request: null,
      }).photos,
      []
    );
  });
});
