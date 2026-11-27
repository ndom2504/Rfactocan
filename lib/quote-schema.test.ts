import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quoteWithConfig } from "./pricing";
import { DEFAULT_PRICING } from "./pricing-config";
import { quoteRequestSchema } from "./quote-schema";
import { fareSnapshotFromJson } from "./booking-lane";

describe("POST /api/quote contract", () => {
  it("accepts the 815 km course payload the client sends", () => {
    const body = quoteRequestSchema.parse({
      kind: "course",
      currency: "CAD",
      distanceKm: 815,
      durationMin: 480,
      units: 1,
    });
    const quote = quoteWithConfig(
      {
        kind: body.kind,
        carrierType: body.carrierType ?? "particulier",
        transportType: body.transportType ?? "CAR",
        fromCountry: body.fromCountry ?? "CA",
        toCountry: body.toCountry ?? "CA",
        currency: body.currency,
        distanceKm: body.distanceKm,
        durationMin: body.durationMin ?? 1,
        units: body.units,
      },
      DEFAULT_PRICING
    );
    assert.ok(quote);
    assert.equal(quote!.clientPays, 80.35);
    assert.equal(quote!.bookingFee, 0);
    assert.equal(quote!.partnerEarns, 74.73);
  });

  it("rejects an incomplete itinerary", () => {
    assert.throws(() =>
      quoteRequestSchema.parse({
        kind: "course",
        currency: "CAD",
        units: 1,
      })
    );
  });

  it("does not rewrite a stored snapshot", () => {
    const stored = JSON.stringify({
      partnerEarns: 12.34,
      clientPays: 20,
      currency: "CAD",
    });
    const parsed = fareSnapshotFromJson(stored);
    assert.equal(parsed?.partnerEarns, 12.34);
    assert.equal(parsed?.clientPays, 20);
  });
});
