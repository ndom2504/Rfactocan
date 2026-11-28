import assert from "node:assert/strict";
import test from "node:test";
import { toStripeAmountUnits } from "./currency";

test("keeps a 0.50 CAD fare instead of bumping it to 1.00", () => {
  assert.equal(toStripeAmountUnits(0.5, "CAD"), 50);
  assert.equal(toStripeAmountUnits(1, "CAD"), 100);
});
