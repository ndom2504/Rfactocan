import assert from "node:assert/strict";
import test from "node:test";
import { agreedFareTotal } from "./negotiation";

test("charges the last chat offer total, not the auto 1 CAD tariff", () => {
  assert.equal(
    agreedFareTotal({
      lastOfferAmount: 0.5,
      offeredPricePerKg: 0.1,
      fareSnapshotJson: JSON.stringify({ clientPays: 1 }),
      weightKg: 5,
      listedPricePerKg: 1,
    }),
    0.5
  );
});

test("does not multiply a total that was stored as offeredPricePerKg", () => {
  assert.equal(
    agreedFareTotal({
      offeredPricePerKg: 0.5,
      fareSnapshotJson: JSON.stringify({ clientPays: 0.5 }),
      weightKg: 5,
      listedPricePerKg: 1,
    }),
    0.5
  );
});

test("falls back to listed total from the quote snapshot", () => {
  assert.equal(
    agreedFareTotal({
      fareSnapshotJson: JSON.stringify({ clientPays: 1 }),
      weightKg: 5,
      listedPricePerKg: 1,
    }),
    1
  );
});
