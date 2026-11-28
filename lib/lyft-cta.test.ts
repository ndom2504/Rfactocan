import assert from "node:assert/strict";
import test from "node:test";
import { communityListingCta } from "./lyft-cta";

test("owner manages their own parcel listing", () => {
  assert.equal(
    communityListingCta({ isOwner: true, listingKind: "colis" }),
    "manage"
  );
});

test("other users carry a published parcel", () => {
  assert.equal(
    communityListingCta({ isOwner: false, listingKind: "colis" }),
    "carry_parcel"
  );
});

test("other users book a ride seat", () => {
  assert.equal(
    communityListingCta({ isOwner: false, feedKind: "RIDE" }),
    "book_seat"
  );
});
