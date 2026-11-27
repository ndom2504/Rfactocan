import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sameCorridor } from "./listing-notify";

describe("sameCorridor", () => {
  const quebecMtl = {
    fromCountry: "CA",
    fromCity: "Québec",
    toCountry: "CA",
    toCity: "Montréal",
  };

  it("matches the same cities ignoring case", () => {
    assert.equal(
      sameCorridor(quebecMtl, {
        fromCountry: "ca",
        fromCity: "québec",
        toCountry: "CA",
        toCity: "Montréal",
      }),
      true
    );
  });

  it("matches when only one city on the corridor is the same", () => {
    assert.equal(
      sameCorridor(quebecMtl, {
        fromCountry: "CA",
        fromCity: "Lévis",
        toCountry: "CA",
        toCity: "Montréal",
      }),
      true
    );
  });

  it("rejects a different country pair", () => {
    assert.equal(
      sameCorridor(quebecMtl, {
        fromCountry: "CA",
        fromCity: "Québec",
        toCountry: "GA",
        toCity: "Libreville",
      }),
      false
    );
  });
});
