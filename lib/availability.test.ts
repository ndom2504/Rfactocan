import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AVAILABILITY_TTL_MS,
  isLaneAvailable,
  isLaneOptedIn,
  isLocationFreshForGeo,
  refreshedUntil,
  serializeAvailability,
  untilAfterToggle,
} from "./availability";

describe("dispatch availability", () => {
  it("treats null as opted out, not available", () => {
    assert.equal(isLaneOptedIn(null), false);
    assert.equal(isLaneAvailable(null), false);
    assert.equal(refreshedUntil(null), null);
    assert.equal(untilAfterToggle(false), null);
  });

  it("keeps opt-in after Until expires until the user turns the lane off", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    assert.equal(isLaneOptedIn(past), true);
    assert.equal(isLaneAvailable(past), false);
    const next = refreshedUntil(past);
    assert.ok(next);
    assert.equal(isLaneAvailable(next), true);
  });

  it("turns a lane on with a future Until", () => {
    const until = untilAfterToggle(true);
    assert.ok(until);
    const delta = until.getTime() - Date.now();
    assert.ok(delta > AVAILABILITY_TTL_MS - 50);
    assert.ok(delta <= AVAILABILITY_TTL_MS);
    assert.equal(isLaneAvailable(until), true);
  });

  it("does not treat a stale GPS fix as live geo", () => {
    assert.equal(isLocationFreshForGeo(null), false);
    assert.equal(
      isLocationFreshForGeo(new Date(Date.now() - 10 * 60_000)),
      false
    );
    assert.equal(isLocationFreshForGeo(new Date()), true);
  });

  it("serializes live vs opted-in-stale vs off", () => {
    const live = serializeAvailability({
      courseAvailableUntil: new Date(Date.now() + 60_000),
      colisAvailableUntil: null,
      lastSeenAt: new Date(),
      lastLat: 45.5,
      lastLng: -73.5,
      lastLocationAt: new Date(),
    });
    assert.equal(live.courseOptedIn, true);
    assert.equal(live.courseAvailable, true);
    assert.equal(live.colisOptedIn, false);
    assert.equal(live.colisAvailable, false);
    assert.equal(live.locationFresh, true);
    assert.equal(live.hasCoordinates, true);
    assert.equal(live.online, true);
  });
});
