import assert from "node:assert/strict";
import test from "node:test";
import {
  filterNearbySuggestions,
  suggestQueryWithAnchor,
} from "./map-suggest";

test("keeps Laurier-Station Talbot and drops an African homonym", () => {
  const qc = { lat: 46.5405, lng: -71.632 };
  const hits = filterNearbySuggestions(
    [
      {
        id: "far",
        address: "Talbot, Cameroun",
        city: "Talbot",
        country: "CM",
        lng: 13.0,
        lat: 7.0,
      },
      {
        id: "near",
        address: "109 Rue Talbot, Laurier-Station, QC",
        city: "Laurier-Station",
        country: "CA",
        lng: -71.633,
        lat: 46.541,
      },
    ],
    qc
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.id, "near");
});

test("keeps an intercity hit when the other pin is already set", () => {
  const sherbrooke = { lat: 45.38, lng: -71.93 };
  const hits = filterNearbySuggestions(
    [
      {
        id: "laurier",
        address: "Laurier-Station, Québec",
        city: "Laurier-Station",
        country: "CA",
        lng: -71.63,
        lat: 46.54,
      },
    ],
    sherbrooke
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0]?.id, "laurier");
});

test("anchors a street query to the pickup city", () => {
  assert.equal(
    suggestQueryWithAnchor("109 Rue Talbot", {
      city: "Laurier-Station",
      country: "CA",
    }),
    "109 Rue Talbot, Laurier-Station, CA"
  );
});
