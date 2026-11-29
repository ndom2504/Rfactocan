import assert from "node:assert/strict";
import test from "node:test";
import { buildTrackingTrust, trustCopy } from "./trip-tracking-trust";

const base = {
  kind: "colis" as const,
  status: "AWAITING_DEPARTURE",
  driverName: "Amina",
  lastLat: null as number | null,
  lastLng: null as number | null,
  lastFixAt: null as string | null,
  lastFixStale: false,
  remainingKm: null as number | null,
  remainingMin: null as number | null,
  etaAt: null as string | null,
  delayMin: 0,
  plannedDepartAt: "2026-11-28T18:00:00.000Z",
  plannedArriveAt: "2026-11-28T19:30:00.000Z",
  startedAt: null as string | null,
  endedAt: null as string | null,
  now: new Date("2026-11-28T17:50:00.000Z"),
};

test("confirmed parcel is not en route before handover", () => {
  const trust = buildTrackingTrust({ ...base, bookingStatus: "ACCEPTED" });
  const enRoute = trust.answers.find((a) => a.id === "enRoute")!;
  assert.equal(enRoute.tone, "wait");
  assert.match(enRoute.answerFr, /n’a pas encore été remis/);
});

test("in-transit parcel is honestly en route", () => {
  const trust = buildTrackingTrust({
    ...base,
    status: "EN_ROUTE",
    bookingStatus: "IN_TRANSIT",
    startedAt: "2026-11-28T18:05:00.000Z",
    lastLat: 45.5,
    lastLng: -73.5,
    lastFixAt: "2026-11-28T18:10:00.000Z",
  });
  const enRoute = trust.answers.find((a) => a.id === "enRoute")!;
  assert.equal(enRoute.tone, "ok");
  assert.match(enRoute.answerFr, /en transit/);
});

test("stale GPS never claims a live position", () => {
  const trust = buildTrackingTrust({
    ...base,
    status: "STALE",
    bookingStatus: "IN_TRANSIT",
    startedAt: "2026-11-28T18:05:00.000Z",
    lastLat: 45.5,
    lastLng: -73.5,
    lastFixAt: "2026-11-28T18:06:00.000Z",
    lastFixStale: true,
  });
  const where = trust.answers.find((a) => a.id === "driverWhere")!;
  assert.equal(where.tone, "warn");
  assert.match(where.answerFr, /pas une position actuelle/);
});

test("ETA is shown when the snapshot has it", () => {
  const trust = buildTrackingTrust({
    ...base,
    status: "EN_ROUTE",
    bookingStatus: "IN_TRANSIT",
    startedAt: "2026-11-28T18:05:00.000Z",
    etaAt: "2026-11-28T19:40:00.000Z",
    remainingMin: 25,
    remainingKm: 12,
  });
  const delivery = trust.answers.find((a) => a.id === "delivery")!;
  assert.equal(delivery.tone, "ok");
  assert.match(delivery.answerFr, /25 min/);
});

test("SOS copy never implies auto-911", () => {
  const trust = buildTrackingTrust({ ...base, bookingStatus: "ACCEPTED" });
  const problem = trust.answers.find((a) => a.id === "problem")!;
  assert.match(problem.answerFr, /n’appelle pas/);
  assert.match(problem.answerEn, /never places that call/);
  const en = trustCopy(problem, "en");
  assert.match(en.answer, /911/);
});

test("late departure is called out before GPS starts", () => {
  const trust = buildTrackingTrust({
    ...base,
    bookingStatus: "ACCEPTED",
    now: new Date("2026-11-28T18:20:00.000Z"),
  });
  const schedule = trust.answers.find((a) => a.id === "schedule")!;
  assert.equal(schedule.tone, "warn");
  assert.match(schedule.answerFr, /Départ en retard/);
});
