import assert from "node:assert/strict";
import test from "node:test";
import { listingPitch, withListingPitch } from "./lyft";

test("builds a passenger ride pitch with both cities", () => {
  assert.equal(
    listingPitch("Montréal", "Toronto", {
      kind: "course",
      role: "passenger",
    }),
    "Je cherche un covoiturage pour Montréal – Toronto"
  );
});

test("keeps extra notes under an updated corridor", () => {
  assert.equal(
    withListingPitch(
      "Je cherche un covoiturage pour Montréal – Ottawa\n2 valises",
      "Montréal",
      "Toronto",
      { kind: "course", role: "passenger" }
    ),
    "Je cherche un covoiturage pour Montréal – Toronto\n2 valises"
  );
});
