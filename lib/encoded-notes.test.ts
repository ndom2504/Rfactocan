import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { publicListingNotes } from "./encoded-notes";

describe("publicListingNotes", () => {
  it("hides quote, route and leftover key=value lines", () => {
    const raw = [
      "[[RFACTO_QUOTE]]",
      "clientPays=93.85",
      "listedSeats=3",
      "perSeatClient=31.28",
      "[[RFACTO_QUOTE]]",
      "[[RFACTO_ROUTE]]",
      "fromAddress=123 rue",
      "fromLng=-73.5",
      "[[RFACTO_ROUTE]]",
      "Merci d’être ponctuel.",
      "units=3",
    ].join("\n");
    const { notes } = publicListingNotes(raw);
    assert.equal(notes.includes("93.85"), false);
    assert.equal(notes.includes("fromLng"), false);
    assert.equal(notes.includes("units="), false);
    assert.equal(notes.includes("Merci"), true);
  });
});
