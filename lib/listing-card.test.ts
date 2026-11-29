import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTripListing,
  formatDriveDuration,
  listingGuests,
  listingSeatsLeft,
  parcelCategoryFromKg,
} from "./listing-card";

describe("listing cards", () => {
  it("stacks confirmed guests before pending and marks the rest", () => {
    const guests = listingGuests(
      [
        {
          status: "ACCEPTED",
          person: { id: "a", displayName: "Ada", avatarUrl: "/a.png" },
        },
        {
          status: "PROPOSED",
          person: { id: "b", displayName: "Bo", avatarUrl: null },
        },
        {
          status: "ACCEPTED",
          person: { id: "a", displayName: "Ada", avatarUrl: "/a.png" },
        },
      ],
      (url) => url
    );
    assert.equal(guests.length, 2);
    assert.equal(guests[0]!.id, "a");
    assert.equal(guests[0]!.pending, false);
    assert.equal(guests[1]!.pending, true);
  });

  it("marks a course full when confirmed seats fill the offer", () => {
    const card = buildTripListing({
      id: "t1",
      kind: "course",
      weightKg: 2,
      departAt: new Date("2026-01-01T12:00:00Z"),
      distanceKm: 12,
      durationMin: 20,
      priceLabel: "10 CAD",
      guests: [
        { id: "a", displayName: "Ada", avatarUrl: null, pending: false },
        { id: "b", displayName: "Bo", avatarUrl: null, pending: false },
      ],
    });
    assert.equal(card.status, "full");
    assert.equal(card.seatsOffered, 2);
    assert.equal(card.seatsConfirmed, 2);
  });

  it("maps parcel weight to a category without inventing a fare", () => {
    assert.equal(parcelCategoryFromKg(1), "small");
    const card = buildTripListing({
      id: "p1",
      resource: "parcel",
      kind: "colis",
      weightKg: 4,
      departAt: new Date("2026-01-01T12:00:00Z"),
      distanceKm: null,
      durationMin: null,
      priceLabel: null,
      guests: [],
    });
    assert.equal(card.parcelCategory, "medium");
    assert.equal(card.status, "available");
    assert.equal(card.priceLabel, null);
    assert.equal(card.vehicleLabel, null);
  });

  it("formats drive time and remaining seats for the Course card", () => {
    assert.equal(formatDriveDuration(4), "4 min");
    assert.equal(formatDriveDuration(95), "1 h 35 min");
    assert.equal(formatDriveDuration(120), "2 h");
    const card = buildTripListing({
      id: "t2",
      kind: "course",
      weightKg: 3,
      departAt: new Date("2026-01-01T12:00:00Z"),
      distanceKm: 124,
      durationMin: 95,
      priceLabel: "18,75 $",
      guests: [],
    });
    assert.equal(listingSeatsLeft(card), 3);
  });
});
