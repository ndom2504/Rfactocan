import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decodePolyline,
  encodePolyline,
  fitStaticPolyline,
  mapboxStaticImageUrl,
  mapboxStaticPosition,
  routeViewportBbox,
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

describe("routeViewportBbox", () => {
  it("keeps a 1.4 km Laurier-Station hop in town, not the world", () => {
    const talbot: [number, number] = [-71.632, 46.540];
    const laurie: [number, number] = [-71.618, 46.548];
    const [west, south, east, north] = routeViewportBbox([talbot, laurie]);
    assert.ok(east - west < 0.12, `lng span ${east - west}`);
    assert.ok(north - south < 0.12, `lat span ${north - south}`);
    assert.ok(west < talbot[0] && talbot[0] < east);
    assert.ok(south < talbot[1] && talbot[1] < north);
  });

  it("frames Québec → Lévis as a river hop, not the province", () => {
    const [west, south, east, north] = routeViewportBbox([
      [-71.208, 46.813],
      [-71.177, 46.738],
    ]);
    assert.ok(east - west < 0.35, `lng span ${east - west}`);
    assert.ok(north - south < 0.35, `lat span ${north - south}`);
  });

  it("centers a wide corridor so both pins stay inside the 2:1 static frame", () => {
    const montreal: [number, number] = [-73.567, 45.502];
    const sherbrooke: [number, number] = [-71.892, 45.404];
    const [west, south, east, north] = routeViewportBbox([
      montreal,
      sherbrooke,
    ]);
    const midLng = (west + east) / 2;
    const midLat = (south + north) / 2;
    const routeMidLng = (montreal[0] + sherbrooke[0]) / 2;
    const routeMidLat = (montreal[1] + sherbrooke[1]) / 2;
    assert.ok(Math.abs(midLng - routeMidLng) < 0.05);
    assert.ok(Math.abs(midLat - routeMidLat) < 0.05);
    assert.ok(west < montreal[0] && sherbrooke[0] < east);
    assert.ok(south < Math.min(montreal[1], sherbrooke[1]));
    assert.ok(north > Math.max(montreal[1], sherbrooke[1]));
    const aspect = (east - west) / (north - south);
    assert.ok(Math.abs(aspect - 2) < 0.15, `aspect ${aspect}`);
  });

  it("still frames Québec → Montréal without collapsing", () => {
    const [west, , east] = routeViewportBbox([
      [-71.208, 46.813],
      [-73.567, 45.502],
    ]);
    assert.ok(east - west > 1.5);
    assert.ok(east - west < 8);
  });

  it("frames Montréal → Toronto at corridor scale, not the globe", () => {
    const [west, south, east, north] = routeViewportBbox([
      [-73.567, 45.502],
      [-79.383, 43.653],
    ]);
    assert.ok(east - west > 4);
    assert.ok(east - west < 14);
    assert.ok(north - south < 8);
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
  it("frames with a bracketed bbox, not auto+padding or lon,lat,zoom,bearing", () => {
    const overlay = staticPathOverlay(-71.2, 46.8, -71.9, 45.4, "abc");
    const bbox = routeViewportBbox([
      [-71.2, 46.8],
      [-71.9, 45.4],
    ]);
    const position = mapboxStaticPosition(bbox);
    const url = mapboxStaticImageUrl("pk.test", overlay, bbox);
    assert.equal(position.startsWith("["), true);
    assert.equal(position.endsWith("]"), true);
    assert.equal(url.includes("/auto/"), false);
    assert.equal(url.includes("padding="), false);
    assert.equal(url.includes(`/${position}/800x400`), true);
    assert.equal(
      url.includes(`/${bbox[0]},${bbox[1]},${bbox[2]},${bbox[3]}/`),
      false
    );
    assert.equal(url.includes(overlay), true);
    assert.equal(url.includes(encodeURIComponent(overlay)), false);
  });
});
