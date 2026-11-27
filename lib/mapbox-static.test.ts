import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decodePolyline,
  encodePolyline,
  fitStaticPolyline,
  mapboxStaticImageUrl,
  staticPathOverlay,
} from "./mapbox-static";

describe("encodePolyline", () => {
  it("encodes the Google precision-5 sample from GeoJSON [lng, lat]", () => {
    const line: [number, number][] = [
      [-120.2, 38.5],
      [-120.95, 40.7],
      [-126.453, 43.252],
    ];
    assert.equal(encodePolyline(line), "_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  });

  it("round-trips decodePolyline", () => {
    const line: [number, number][] = [
      [-71.208, 46.813],
      [-71.899, 45.404],
    ];
    const decoded = decodePolyline(encodePolyline(line));
    assert.equal(decoded.length, 2);
    assert.ok(Math.abs(decoded[0]![0] - line[0]![0]) < 1e-5);
    assert.ok(Math.abs(decoded[0]![1] - line[0]![1]) < 1e-5);
  });
});

describe("fitStaticPolyline", () => {
  it("shrinks an oversized polyline so the Static URL fits", () => {
    const many: [number, number][] = [];
    for (let i = 0; i < 400; i++) {
      many.push([-71.2 - i * 0.01, 46.8 - i * 0.005]);
    }
    const fitted = fitStaticPolyline(
      encodePolyline(many),
      -71.2,
      46.8,
      -75.2,
      44.8,
      "pk.test"
    );
    assert.ok(fitted);
    assert.ok(fitted!.url.length <= 7800);
    assert.match(fitted!.overlay, /^path-6\+2563EB-1\.0\(/);
  });
});

describe("staticPathOverlay", () => {
  it("URI-encodes the polyline once and does not prefix enc:", () => {
    const polyline = "_p~iF~ps|U_ulLnnqC_mqNvxq`@";
    const overlay = staticPathOverlay(-120.2, 38.5, -126.453, 43.252, polyline);
    assert.match(overlay, /^path-6\+2563EB-1\.0\(/);
    assert.equal(overlay.includes("enc:"), false);
    assert.equal(overlay.includes(encodeURIComponent(polyline)), true);
    assert.equal(overlay.includes(polyline + ")"), false);
    assert.match(overlay, /pin-s-a\+28541d\(-120\.2,38\.5\)/);
    assert.match(overlay, /pin-s-b\+d8b24c\(-126\.453,43\.252\)/);
  });

  it("encodes reserved polyline characters like ?", () => {
    const overlay = staticPathOverlay(-90, 40, -91, 40, "_ocsF~bidP?~hbE");
    assert.equal(overlay.includes("?"), false);
    assert.equal(overlay.includes("%3F"), true);
  });
});

describe("mapboxStaticImageUrl", () => {
  it("uses auto framing, padding, and does not encode the whole overlay twice", () => {
    const overlay = staticPathOverlay(-71.2, 46.8, -71.9, 45.4, "abc");
    const url = mapboxStaticImageUrl("pk.test", overlay);
    assert.equal(url.includes("/auto/800x400@2x"), true);
    assert.equal(url.includes("padding=48"), true);
    assert.equal(url.includes(overlay), true);
    assert.equal(url.includes(encodeURIComponent(overlay)), false);
  });
});
