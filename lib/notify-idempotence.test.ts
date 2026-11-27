import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bookingEventKey,
  corridorEventKey,
  isPrismaUniqueConflict,
} from "./notify-idempotence";

describe("notification idempotence", () => {
  it("treats Prisma P2002 as a duplicate event, not a crash", () => {
    assert.equal(isPrismaUniqueConflict({ code: "P2002" }), true);
    assert.equal(isPrismaUniqueConflict({ code: "P2003" }), false);
    assert.equal(isPrismaUniqueConflict("nope"), false);
    assert.equal(isPrismaUniqueConflict(null), false);
  });

  it("builds stable event keys", () => {
    assert.equal(
      bookingEventKey("b1", "SEAT_RESERVED"),
      "booking:b1:SEAT_RESERVED"
    );
    assert.equal(
      bookingEventKey("b1", "PAYMENT_AUTHORIZED", "sender"),
      "booking:b1:PAYMENT_AUTHORIZED:sender"
    );
    assert.equal(
      corridorEventKey("trip", "t1", "u9"),
      "corridor:trip:t1:user:u9"
    );
  });
});
