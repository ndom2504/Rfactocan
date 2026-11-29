import assert from "node:assert/strict";
import test from "node:test";
import {
  delayMinutes,
  departureDelayMin,
  displayTrackingStatus,
  distanceToPolylineM,
  pingIntervalMs,
  remainingKmTo,
  shouldAcceptPing,
} from "./trip-tracking-geo";

test("remaining km Québec–Montréal ballpark", () => {
  const km = remainingKmTo(46.8139, -71.208, 45.5017, -73.5673);
  assert.ok(km > 200 && km < 280, String(km));
});

test("on-route point is within 800 m of the line", () => {
  const line: [number, number][] = [
    [-71.208, 46.8139],
    [-73.5673, 45.5017],
  ];
  const midLat = (46.8139 + 45.5017) / 2;
  const midLng = (-71.208 + -73.5673) / 2;
  const d = distanceToPolylineM(midLat, midLng, line);
  assert.ok(d != null && d < 800, String(d));
});

test("off-route point exceeds deviation", () => {
  const line: [number, number][] = [
    [-71.2, 46.8],
    [-73.5, 45.5],
  ];
  const d = distanceToPolylineM(48.0, -68.0, line);
  assert.ok(d != null && d > 800, String(d));
});

test("ping throttle rejects bursts", () => {
  const last = new Date("2026-11-28T15:00:00Z");
  const soon = new Date("2026-11-28T15:00:03Z");
  const later = new Date("2026-11-28T15:00:12Z");
  assert.equal(shouldAcceptPing(last, soon, 15), false);
  assert.equal(shouldAcceptPing(last, later, 15), true);
  assert.equal(shouldAcceptPing(null, soon, 15), true);
});

test("delay and stale display", () => {
  const planned = new Date("2026-11-28T18:00:00Z");
  const eta = new Date("2026-11-28T18:20:00Z");
  assert.equal(delayMinutes(eta, planned), 20);
  assert.equal(
    displayTrackingStatus({
      dbStatus: "EN_ROUTE",
      remainingKm: 12,
      delayMin: 20,
      lastFixAt: new Date(),
      endedAt: null,
    }),
    "DELAYED"
  );
  assert.equal(
    displayTrackingStatus({
      dbStatus: "EN_ROUTE",
      remainingKm: 1.2,
      delayMin: 0,
      lastFixAt: new Date(),
      endedAt: null,
    }),
    "ARRIVING"
  );
  assert.equal(
    displayTrackingStatus({
      dbStatus: "EN_ROUTE",
      remainingKm: 40,
      delayMin: 0,
      lastFixAt: new Date("2026-11-28T10:00:00Z"),
      endedAt: null,
      now: new Date("2026-11-28T10:05:00Z"),
    }),
    "STALE"
  );
});

test("late departure before start is DELAYED", () => {
  const planned = new Date("2026-11-28T18:00:00Z");
  const now = new Date("2026-11-28T18:20:00Z");
  assert.equal(departureDelayMin(planned, now), 20);
  assert.equal(
    displayTrackingStatus({
      dbStatus: "IDLE",
      remainingKm: null,
      delayMin: 0,
      lastFixAt: null,
      endedAt: null,
      startedAt: null,
      plannedDepartAt: planned,
      now,
    }),
    "DELAYED"
  );
});

test("idle ping interval is slower than moving", () => {
  assert.ok(pingIntervalMs(0) > pingIntervalMs(12));
});

test("completed wins over delay", () => {
  assert.equal(
    displayTrackingStatus({
      dbStatus: "EN_ROUTE",
      remainingKm: 1,
      delayMin: 40,
      lastFixAt: new Date(),
      endedAt: new Date(),
    }),
    "COMPLETED"
  );
});
