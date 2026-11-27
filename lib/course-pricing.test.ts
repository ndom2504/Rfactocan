import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  billableSeatCount,
  courseContributionCad,
  coursePricingEngine,
} from "./course-pricing";
import { DEFAULT_PRICING, mergePricingConfig } from "./pricing-config";
import { quoteWithConfig } from "./pricing";

const TABLE: Array<[number, number]> = [
  [50, 6.5],
  [100, 13],
  [200, 24],
  [250, 29.5],
  [300, 34],
  [352, 38.68],
  [500, 52],
  [815, 80.35],
  [1000, 97],
];

describe("coursePricingEngine grid v2", () => {
  it("matches the progressive 0.13 / 0.11 / 0.09 table", () => {
    for (const [km, expected] of TABLE) {
      assert.equal(
        courseContributionCad(km, DEFAULT_PRICING),
        expected,
        `${km} km`
      );
    }
  });

  it("uses 352 km as the published worked example", () => {
    const quote = quoteWithConfig({
      kind: "course",
      carrierType: "particulier",
      transportType: "CAR",
      fromCountry: "CA",
      toCountry: "CA",
      currency: "CAD",
      distanceKm: 352,
      durationMin: 220,
      units: 1,
    });
    assert.ok(quote);
    assert.equal(quote!.clientPays, 38.68);
    assert.equal(quote!.contribution, 38.68);
    assert.equal(quote!.bookingFee, 0);
    assert.equal(quote!.rfactoFee, 2.71);
    assert.equal(quote!.partnerEarns, 35.97);
    assert.equal(quote!.listedUnitPrice, 38.68);
    assert.equal(
      Math.round((quote!.clientPays - quote!.rfactoFee - quote!.partnerEarns) * 100),
      0
    );
  });

  it("applies 7 / 93 on every table distance", () => {
    for (const [km, expected] of TABLE) {
      const raw = coursePricingEngine({
        distanceKm: km,
        seats: 1,
        config: DEFAULT_PRICING,
      });
      assert.equal(raw.clientPaysCad, expected);
      assert.equal(raw.bookingFeeCad, 0);
      assert.equal(
        Math.round((raw.commissionCad + raw.partnerCad) * 100),
        Math.round(expected * 100)
      );
      assert.equal(
        Math.round(raw.commissionCad * 100),
        Math.round(expected * 0.07 * 100)
      );
    }
  });

  it("prices several confirmed seats without mixing listed inventory", () => {
    const raw = coursePricingEngine({
      distanceKm: 352,
      seats: 2,
      listedSeats: 4,
      config: DEFAULT_PRICING,
    });
    assert.equal(raw.seats, 2);
    assert.equal(raw.listedSeats, 4);
    assert.equal(raw.clientPaysCad, 77.36);
    assert.equal(raw.partnerCad, 71.94);
  });

  it("returns zero for invalid distance or no seats", () => {
    assert.equal(courseContributionCad(0, DEFAULT_PRICING), 0);
    assert.equal(courseContributionCad(-10, DEFAULT_PRICING), 0);
    assert.equal(courseContributionCad(Number.NaN, DEFAULT_PRICING), 0);
    const empty = coursePricingEngine({
      distanceKm: 100,
      seats: 1,
      listedSeats: 0,
      config: DEFAULT_PRICING,
    });
    assert.equal(empty.seats, 0);
    assert.equal(empty.clientPaysCad, 0);
  });

  it("accepts fractional kilometres", () => {
    const a = courseContributionCad(100, DEFAULT_PRICING);
    const b = courseContributionCad(100.4, DEFAULT_PRICING);
    assert.equal(a, 13);
    assert.ok(b > a);
  });

  it("counts only confirmed seats toward driver pay", () => {
    assert.equal(
      billableSeatCount([
        { status: "PROPOSED", seatsCount: 2 },
        { status: "AWAITING_PAYMENT", seatsCount: 1 },
        { status: "CANCELLED", seatsCount: 1 },
        { status: "ACCEPTED", seatsCount: 1 },
        { status: "DELIVERED", seatsCount: 2 },
      ]),
      3
    );
  });

  it("does not rewrite a stored AppSetting until gridVersion is old", () => {
    const upgraded = mergePricingConfig({
      course: {
        bands: [
          { upToKm: 100, perKm: 0.12 },
          { upToKm: 250, perKm: 0.09 },
          { perKm: 0.07 },
        ],
        bookingFeeCad: 1.5,
      },
    });
    assert.equal(upgraded.course.gridVersion, 2);
    assert.equal(upgraded.course.bands[0]?.perKm, 0.13);
    assert.equal(upgraded.course.bookingFeeCad, 0);
    assert.equal(upgraded.parcel.rfactoShare, 0.12);
  });
});
