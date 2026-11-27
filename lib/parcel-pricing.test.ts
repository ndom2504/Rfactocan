import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parcelCategoryForKg, parcelPricingEngine } from "./parcel-pricing";
import { DEFAULT_PRICING } from "./pricing-config";
import { quoteWithConfig } from "./pricing";

describe("parcelPricingEngine", () => {
  it("picks category by weight", () => {
    assert.equal(parcelCategoryForKg(1.5, DEFAULT_PRICING)?.id, "small");
    assert.equal(parcelCategoryForKg(5, DEFAULT_PRICING)?.id, "medium");
    assert.equal(parcelCategoryForKg(9, DEFAULT_PRICING)?.id, "large");
    assert.equal(parcelCategoryForKg(12, DEFAULT_PRICING), null);
  });

  it("prices medium parcel as base + km", () => {
    const raw = parcelPricingEngine({
      distanceKm: 100,
      weightKg: 4,
      config: DEFAULT_PRICING,
    });
    assert.equal(raw.blocked, false);
    if (raw.blocked) return;
    assert.equal(raw.transportCad, 5);
    assert.equal(Number(raw.partnerCad.toFixed(2)), 4.4);
    assert.equal(Number(raw.commissionCad.toFixed(2)), 0.6);
  });

  it("keeps extras off the carrier split", () => {
    const quote = quoteWithConfig({
      kind: "colis",
      carrierType: "particulier",
      transportType: "CAR",
      fromCountry: "CA",
      toCountry: "CA",
      currency: "CAD",
      distanceKm: 50,
      durationMin: 40,
      units: 2,
      extras: { urgent: true },
    });
    assert.ok(quote);
    assert.equal(quote!.category, "small");
    assert.equal(quote!.contribution, 2);
    assert.equal(quote!.extras, 0);
  });
});
