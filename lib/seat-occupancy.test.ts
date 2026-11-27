import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  lastSeatConflict,
  remainingSeats,
  tripOfferedSeats,
} from "./seat-occupancy";

describe("last seat", () => {
  it("blocks a booking that would overfill the trip", () => {
    const offered = tripOfferedSeats(3);
    const remaining = remainingSeats(offered, 2);
    assert.equal(remaining, 1);
    assert.equal(lastSeatConflict(2, remaining), true);
    assert.equal(lastSeatConflict(1, remaining), false);
  });

  it("treats a full trip as remaining 0", () => {
    assert.equal(remainingSeats(2, 2), 0);
    assert.equal(lastSeatConflict(1, 0), true);
  });
});
