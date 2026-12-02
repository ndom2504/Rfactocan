import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fitsDispatchWave,
  haversineKm,
  nextWave,
  waveRule,
  type DispatchCandidate,
  type DispatchListing,
} from "./dispatch-match";

const listing: DispatchListing = {
  fromCountry: "CA",
  fromCity: "Montréal",
  toCountry: "CA",
  toCity: "Québec",
  weightKg: 2,
  pickupLat: 45.5,
  pickupLng: -73.57,
};

function candidate(
  partial: Partial<DispatchCandidate> & Pick<DispatchCandidate, "id">
): DispatchCandidate {
  return {
    lastLat: null,
    lastLng: null,
    lastLocationAt: null,
    listings: [],
    ...partial,
  };
}

describe("dispatch waves", () => {
  it("uses 15 km then 40 then 100 then corridor-only", () => {
    assert.equal(waveRule(1).radiusKm, 15);
    assert.equal(nextWave(1)?.wave, 2);
    assert.equal(nextWave(3)?.radiusKm, 0);
    assert.equal(nextWave(4), null);
  });

  it("matches wave 1 on the same pickup city via a peer listing", () => {
    const peer = candidate({
      id: "driver",
      listings: [
        {
          fromCountry: "CA",
          fromCity: "Montréal",
          toCountry: "CA",
          toCity: "Québec",
          weightKg: 4,
        },
      ],
    });
    assert.equal(
      fitsDispatchWave({
        listing,
        candidate: peer,
        wave: 1,
        candidateListingsAreTrips: true,
      }),
      true
    );
  });

  it("matches idle GPS in radius only when the fix is fresh", () => {
    const now = Date.now();
    const nearby = candidate({
      id: "idle",
      lastLat: 45.51,
      lastLng: -73.56,
      lastLocationAt: new Date(now),
    });
    assert.ok(haversineKm(45.5, -73.57, 45.51, -73.56) < 15);
    assert.equal(
      fitsDispatchWave({
        listing,
        candidate: nearby,
        wave: 1,
        candidateListingsAreTrips: true,
        nowMs: now,
      }),
      true
    );
    assert.equal(
      fitsDispatchWave({
        listing,
        candidate: {
          ...nearby,
          lastLocationAt: new Date(now - 10 * 60_000),
        },
        wave: 1,
        candidateListingsAreTrips: true,
        nowMs: now,
      }),
      false
    );
  });

  it("does not use reverse corridor on wave 4", () => {
    const reverse = candidate({
      id: "rev",
      listings: [
        {
          fromCountry: "CA",
          fromCity: "Québec",
          toCountry: "CA",
          toCity: "Montréal",
          weightKg: 4,
        },
      ],
    });
    assert.equal(
      fitsDispatchWave({
        listing,
        candidate: reverse,
        wave: 4,
        candidateListingsAreTrips: true,
      }),
      false
    );
  });

  it("accepts a one-city corridor on wave 4", () => {
    const along = candidate({
      id: "along",
      listings: [
        {
          fromCountry: "CA",
          fromCity: "Lévis",
          toCountry: "CA",
          toCity: "Québec",
          weightKg: 4,
        },
      ],
    });
    assert.equal(
      fitsDispatchWave({
        listing: {
          ...listing,
          fromCity: "Montréal",
          toCity: "Québec",
        },
        candidate: along,
        wave: 4,
        candidateListingsAreTrips: true,
      }),
      true
    );
  });
});
