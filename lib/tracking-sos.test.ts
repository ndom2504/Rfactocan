import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  emergencyDialHref,
  formatSosDetails,
  isSosCategory,
  pickSosBookingId,
  sosToDisputeReason,
} from "./tracking-sos";

describe("tracking SOS", () => {
  it("maps categories to existing dispute reasons", () => {
    assert.equal(sosToDisputeReason("BEHAVIOR"), "BEHAVIOR");
    assert.equal(sosToDisputeReason("ACCIDENT"), "OTHER");
    assert.equal(isSosCategory("ACCIDENT"), true);
    assert.equal(isSosCategory("HACK"), false);
  });

  it("never auto-dials: 911 is a manual tel: link", () => {
    assert.equal(emergencyDialHref(), "tel:911");
  });

  it("embeds trip id and GPS in the support payload", () => {
    const text = formatSosDetails({
      category: "SAFETY",
      details: "Comportement inquiétant à bord.",
      tripId: "trip1",
      latitude: 46.8139,
      longitude: -71.208,
    });
    assert.match(text, /SOS SAFETY/);
    assert.match(text, /trip1/);
    assert.match(text, /46\.8139/);
    assert.match(text, /Comportement/);
  });

  it("picks the passenger booking, not a stranger's", () => {
    const bookings = [
      { id: "b1", senderId: "p1", status: "ACCEPTED" },
      { id: "b2", senderId: "p2", status: "ACCEPTED" },
    ];
    assert.equal(
      pickSosBookingId({
        userId: "p2",
        tripUserId: "d1",
        bookings,
      }),
      "b2"
    );
    assert.equal(
      pickSosBookingId({
        userId: "stranger",
        tripUserId: "d1",
        bookings,
      }),
      null
    );
    assert.equal(
      pickSosBookingId({
        userId: "d1",
        tripUserId: "d1",
        bookings,
      }),
      "b1"
    );
  });
});
