import assert from "node:assert/strict";
import test from "node:test";
import {
  isHistoricalPing,
  mergeQueuedPoints,
  pointId,
  shouldSkipIdle,
  type GpsQueuedPoint,
} from "./gps-queue";

function pt(
  partial: Partial<GpsQueuedPoint> & { recordedAt: string; latitude: number }
): GpsQueuedPoint {
  const tripId = partial.tripId ?? "t1";
  const longitude = partial.longitude ?? -73.5;
  const recordedAt = partial.recordedAt;
  return {
    id: pointId({
      tripId,
      latitude: partial.latitude,
      longitude,
      recordedAt,
    }),
    tripId,
    latitude: partial.latitude,
    longitude,
    accuracyM: 12,
    speedMps: partial.speedMps ?? 12,
    heading: 90,
    recordedAt,
  };
}

test("dedupes the same capture", () => {
  const a = pt({ latitude: 45.5, recordedAt: "2026-11-29T12:00:00.000Z" });
  const merged = mergeQueuedPoints({ tripId: "t1", points: [a] }, [a]);
  assert.equal(merged.points.length, 1);
});

test("keeps chronological order", () => {
  const later = pt({ latitude: 45.51, recordedAt: "2026-11-29T12:00:20.000Z" });
  const earlier = pt({ latitude: 45.5, recordedAt: "2026-11-29T12:00:10.000Z" });
  const merged = mergeQueuedPoints({ tripId: "t1", points: [later] }, [earlier]);
  assert.equal(merged.points[0]?.recordedAt, earlier.recordedAt);
  assert.equal(merged.points[1]?.recordedAt, later.recordedAt);
});

test("drops idle duplicates under 40s and 25m", () => {
  const a = pt({
    latitude: 45.5,
    longitude: -73.5,
    speedMps: 0.2,
    recordedAt: "2026-11-29T12:00:00.000Z",
  });
  const b = pt({
    latitude: 45.50001,
    longitude: -73.5,
    speedMps: 0.1,
    recordedAt: "2026-11-29T12:00:10.000Z",
  });
  assert.equal(shouldSkipIdle(b, a), true);
});

test("does not treat a 3-minute-old ping as live", () => {
  const now = Date.parse("2026-11-29T12:04:00.000Z");
  assert.equal(
    isHistoricalPing("2026-11-29T12:00:00.000Z", now),
    true
  );
  assert.equal(
    isHistoricalPing("2026-11-29T12:03:30.000Z", now),
    false
  );
});
