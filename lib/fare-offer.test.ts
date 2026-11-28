import assert from "node:assert/strict";
import test from "node:test";
import { chatReplyListPreview } from "./chat-reply";
import {
  encodeFareOffer,
  fareOfferPreview,
  parseFareOffer,
} from "./fare-offer";

test("parses LF and CRLF fare offers", () => {
  const encoded = encodeFareOffer(
    { amount: 13, currency: "CAD", units: 1, perUnit: 13 },
    "Proposition de tarif : 13 CAD"
  );
  const crlf = encoded.replace(/\n/g, "\r\n");
  for (const raw of [encoded, crlf]) {
    const { offer, rest } = parseFareOffer(raw);
    assert.equal(offer?.amount, 13);
    assert.equal(offer?.currency, "CAD");
    assert.match(rest, /Proposition de tarif/);
    assert.equal(fareOfferPreview(raw)?.includes("13"), true);
  }
});

test("inbox preview never leaks the machine marker", () => {
  const raw =
    "[[RFACTO_FARE_OFFER]]\r\namount=13\r\ncurrency=CAD\r\nunits=1\r\nperUnit=13\r\n[[RFACTO_FARE_OFFER]]\r\nProposition de tarif : 13 CAD";
  const preview = fareOfferPreview(raw) ?? "";
  assert.equal(preview.includes("RFACTO"), false);
  assert.equal(preview.includes("amount="), false);
  assert.equal(chatReplyListPreview(raw).includes("RFACTO"), false);
  assert.match(chatReplyListPreview(raw), /13/);
});
