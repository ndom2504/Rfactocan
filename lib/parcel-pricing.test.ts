import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parcelCategoryForKg,
  parcelPricingEngine,
  parcelTransportCad,
} from "./parcel-pricing";
import { DEFAULT_PRICING, mergePricingConfig } from "./pricing-config";
import { quoteWithConfig } from "./pricing";

const formula = DEFAULT_PRICING.parcel.formula;

describe("parcelPricingEngine", () => {
  it("picks category by weight up to 1000 kg", () => {
    assert.equal(parcelCategoryForKg(1.5, DEFAULT_PRICING)?.id, "small");
    assert.equal(parcelCategoryForKg(90, DEFAULT_PRICING)?.id, "bulk");
    assert.equal(parcelCategoryForKg(200, DEFAULT_PRICING)?.id, "pallet");
    assert.equal(parcelCategoryForKg(800, DEFAULT_PRICING)?.id, "freight");
    assert.equal(parcelCategoryForKg(1000, DEFAULT_PRICING)?.id, "freight");
    assert.equal(parcelCategoryForKg(1001, DEFAULT_PRICING), null);
  });

  it("uses H + A·kg^α + R·km·(1 + kg/M)", () => {
    const kg = 5;
    const km = 40;
    const expected =
      formula.handlingCad +
      formula.weightCoeff * kg ** formula.weightExp +
      formula.perKmCad * km * (1 + kg / formula.massKmKg);
    assert.equal(
      Number(parcelTransportCad(km, kg, formula).toFixed(4)),
      Number(expected.toFixed(4))
    );
  });

  it("charges more for a longer trip at the same weight", () => {
    const short = parcelPricingEngine({
      distanceKm: 40,
      weightKg: 5,
      config: DEFAULT_PRICING,
    });
    const long = parcelPricingEngine({
      distanceKm: 400,
      weightKg: 5,
      config: DEFAULT_PRICING,
    });
    assert.equal(short.blocked, false);
    assert.equal(long.blocked, false);
    if (short.blocked || long.blocked) return;
    assert.ok(long.clientPaysCad > short.clientPaysCad);
  });

  it("charges more for a heavier parcel at the same distance", () => {
    const light = parcelPricingEngine({
      distanceKm: 80,
      weightKg: 8,
      config: DEFAULT_PRICING,
    });
    const heavy = parcelPricingEngine({
      distanceKm: 80,
      weightKg: 400,
      config: DEFAULT_PRICING,
    });
    assert.equal(light.blocked, false);
    assert.equal(heavy.blocked, false);
    if (light.blocked || heavy.blocked) return;
    assert.ok(heavy.clientPaysCad > light.clientPaysCad);
  });

  it("quotes 1000 kg and blocks above", () => {
    const ok = parcelPricingEngine({
      distanceKm: 50,
      weightKg: 1000,
      config: DEFAULT_PRICING,
    });
    const over = parcelPricingEngine({
      distanceKm: 50,
      weightKg: 1001,
      config: DEFAULT_PRICING,
    });
    assert.equal(ok.blocked, false);
    assert.equal(over.blocked, true);
  });

  it("replaces a stored grid v3 formula with the halved v4 rates", () => {
    const merged = mergePricingConfig({
      parcel: {
        gridVersion: 3,
        formula: {
          handlingCad: 3.5,
          weightCoeff: 1.8,
          perKmCad: 0.1,
        },
      },
    });
    assert.equal(merged.parcel.gridVersion, 4);
    assert.equal(merged.parcel.formula.handlingCad, 1.75);
    assert.equal(merged.parcel.formula.weightCoeff, 0.9);
    assert.equal(merged.parcel.formula.perKmCad, 0.05);
    const old =
      3.5 + 1.8 * 25 ** 0.65 + 0.1 * 170 * (1 + 25 / 120);
    const next = parcelTransportCad(170, 25, merged.parcel.formula);
    assert.equal(Number(next.toFixed(2)), Number((old / 2).toFixed(2)));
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
    assert.equal(quote!.extras, 0);
    assert.ok((quote!.distanceKm ?? 0) > 0);
  });
});
