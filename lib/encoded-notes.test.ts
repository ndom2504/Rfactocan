import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  publicAcceptedGoods,
  publicListingNotes,
  publicListingText,
} from "./encoded-notes";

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

  it("does not leak a quote marker when a route block follows", () => {
    const raw = [
      "[[RFACTO_QUOTE]]",
      "clientPays=10",
      "[[RFACTO_ROUTE]]",
      "fromAddress=A",
      "[[RFACTO_ROUTE]]",
      "[[RFACTO_QUOTE]]",
      "Pot de sucre",
    ].join("\n");
    const { notes } = publicListingNotes(raw);
    assert.equal(notes.includes("RFACTO"), false);
    assert.equal(notes.includes("[["), false);
    assert.equal(notes.includes("Pot de sucre"), true);
  });

  it("strips an inline truncated quote dump from accepted goods", () => {
    const raw =
      "[[RFACTO_QUOTE]] clientPays=2.01 partnerEarns=1.77 rfactoFee=0.24 takeRate=0.12 listedUnitPrice=2.01 currency=CAD contribution=2.01 bookingFee=0 extras=0 category=medium [[RFACTO_Q";
    assert.equal(publicListingText(raw), "");
    assert.equal(publicAcceptedGoods(raw), "");
    assert.equal(publicAcceptedGoods("Documents, vêtements"), "Documents, vêtements");
  });
});
