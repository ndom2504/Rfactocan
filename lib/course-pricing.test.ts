import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { courseContributionCad, coursePricingEngine } from "./course-pricing";
import { DEFAULT_PRICING } from "./pricing-config";
import { quoteWithConfig } from "./pricing";

describe("coursePricingEngine", () => {
  it("uses progressive bands for 815 km (spec example)", () => {
    const contribution = courseContributionCad(815, DEFAULT_PRICING);
    assert.equal(Number(contribution.toFixed(2)), 65.05);
    const raw = coursePricingEngine({
      distanceKm: 815,
      seats: 1,
      config: DEFAULT_PRICING,
    });
    assert.equal(Number(raw.contributionCad.toFixed(2)), 65.05);
    assert.equal(raw.bookingFeeCad, 1.5);
    assert.equal(Number(raw.clientPaysCad.toFixed(2)), 66.55);
    assert.equal(Number(raw.partnerCad.toFixed(2)), 60.5);
    assert.equal(Number(raw.commissionCad.toFixed(2)), 4.55);
  });

  it("quotes CAD snapshot matching the published split", () => {
    const quote = quoteWithConfig({
      kind: "course",
      carrierType: "particulier",
      transportType: "CAR",
      fromCountry: "CA",
      toCountry: "CA",
      currency: "CAD",
      distanceKm: 815,
      durationMin: 480,
      units: 1,
    });
    assert.ok(quote);
    assert.equal(quote!.contribution, 65.05);
    assert.equal(quote!.bookingFee, 1.5);
    assert.equal(quote!.clientPays, 66.55);
    assert.equal(quote!.partnerEarns, 60.5);
    assert.equal(quote!.rfactoFee, 4.55);
    assert.equal(quote!.listedUnitPrice, 65.05);
  });

  it("caps billed seats to listed seats", () => {
    const raw = coursePricingEngine({
      distanceKm: 100,
      seats: 8,
      listedSeats: 3,
      config: DEFAULT_PRICING,
    });
    assert.equal(raw.seats, 3);
    assert.equal(Number(raw.contributionCad.toFixed(2)), 36);
  });
});
