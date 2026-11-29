import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateHandoverCode,
  handoverCodesMatch,
  handoverExpiry,
  normalizeHandoverCode,
  otpPhase,
} from "./handover";

describe("parcel handover OTP", () => {
  it("generates a 6-char unambiguous code", () => {
    const code = generateHandoverCode();
    assert.equal(code.length, 6);
    assert.equal(/^[A-Z0-9]+$/.test(code), true);
    assert.equal(/[01IO]/.test(code), false);
  });

  it("accepts the same code regardless of case and spaces", () => {
    assert.equal(handoverCodesMatch("AB3DK9", " ab3dk9 "), true);
    assert.equal(handoverCodesMatch("AB3DK9", "AB3DK8"), false);
  });

  it("expires after the configured window", () => {
    const soon = handoverExpiry(0);
    assert.ok(soon.getTime() <= Date.now());
    const later = handoverExpiry(48);
    assert.ok(later.getTime() > Date.now() + 47 * 3600_000);
  });

  it("strips junk from typed codes", () => {
    assert.equal(normalizeHandoverCode("ab-3 dk9"), "AB3DK9");
  });

  it("uses pickup OTP after payment and delivery OTP in transit", () => {
    assert.equal(otpPhase("ACCEPTED"), "pickup");
    assert.equal(otpPhase("IN_TRANSIT"), "delivery");
    assert.equal(otpPhase("HANDED_OVER"), null);
    assert.equal(otpPhase("DELIVERED"), null);
  });
});
