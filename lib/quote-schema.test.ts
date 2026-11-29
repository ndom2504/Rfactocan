import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quoteWithConfig } from "./pricing";
import { DEFAULT_PRICING } from "./pricing-config";
import { quoteRequestSchema } from "./quote-schema";
import { fareSnapshotFromJson } from "./booking-lane";
import {
  publicClientPriceAmount,
  publicClientPriceLabel,
  type QuoteBreakdown,
} from "./quote";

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

describe("publicClientPriceLabel", () => {
  const fare: QuoteBreakdown = {
    currency: "CAD",
    clientPays: 93.85,
    partnerEarns: 75.1,
    rfactoFee: 18.75,
    takeRate: 0.2,
    listedUnitPrice: 31.28,
    units: 3,
    minApplied: false,
  };

  it("shows only the client per-seat price, not driver net or Rfacto fee", () => {
    const label = publicClientPriceLabel(fare, {
      kind: "course",
      seatsOffered: 3,
    });
    assert.ok(label);
    assert.equal(label!.includes("75"), false);
    assert.equal(label!.includes("18,75") || label!.includes("18.75"), false);
    assert.equal(label!.includes("93"), false);
  });

  it("splits a total stored as listedUnitPrice across offered seats", () => {
    const label = publicClientPriceLabel(
      { ...fare, listedUnitPrice: 93.85 },
      { kind: "course", seatsOffered: 3 }
    );
    assert.ok(label);
    assert.equal(label!.includes("93"), false);
  });

  it("divides a 3-seat total when listedUnitPrice was stored as the total", () => {
    assert.equal(
      publicClientPriceAmount(
        { ...fare, listedUnitPrice: 93.85, units: 1 },
        { kind: "course", seatsOffered: 3 }
      ),
      93.85 / 3
    );
  });

  it("shows the client parcel price without driver net or Rfacto fee", () => {
    const label = publicClientPriceLabel(
      { ...fare, listedUnitPrice: 93.85, units: 1 },
      { kind: "colis" }
    );
    assert.ok(label);
    assert.equal(label!.includes("75"), false);
    assert.equal(label!.includes("18,75") || label!.includes("18.75"), false);
  });
});
