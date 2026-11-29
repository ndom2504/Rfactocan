/** Pure GPS helpers for live trip tracking (no Prisma). */

export type LngLat = [number, number];

const EARTH_M = 6371000;

function toRad(n: number) {
  return (n * Math.PI) / 180;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return EARTH_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointToSegmentMeters(
  lat: number,
  lng: number,
  a: LngLat,
  b: LngLat
) {
  const ax = a[0];
  const ay = a[1];
  const bx = b[0];
  const by = b[1];
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) {
    return haversineMeters(lat, lng, ay, ax);
  }
  const t = Math.max(
    0,
    Math.min(1, ((lng - ax) * dx + (lat - ay) * dy) / (dx * dx + dy * dy))
  );
  return haversineMeters(lat, lng, ay + t * dy, ax + t * dx);
}

/** Shortest distance from a point to a GeoJSON [lng, lat] line. */
export function distanceToPolylineM(
  lat: number,
  lng: number,
  line: LngLat[]
) {
  if (line.length === 0) return null;
  if (line.length === 1) {
    const only = line[0]!;
    return haversineMeters(lat, lng, only[1], only[0]);
  }
  let min = Infinity;
  for (let i = 1; i < line.length; i++) {
    const d = pointToSegmentMeters(lat, lng, line[i - 1]!, line[i]!);
    if (d < min) min = d;
  }
  return min;
}

export function remainingKmTo(
  lat: number,
  lng: number,
  destLat: number,
  destLng: number
) {
  return Math.round((haversineMeters(lat, lng, destLat, destLng) / 1000) * 10) / 10;
}

/** ETA from remaining km and optional speed (m/s). Fallback ~35 km/h. */
export function etaFromRemaining(remainingKm: number, speedMps?: number | null) {
  const kmh =
    speedMps && speedMps > 1 ? Math.min(120, speedMps * 3.6) : 35;
  const hours = remainingKm / Math.max(8, kmh);
  return Math.max(1, Math.round(hours * 60));
}

export const PING_MIN_INTERVAL_MS = 8_000;
export const PING_IDLE_INTERVAL_MS = 40_000;
export const STALE_AFTER_MS = 120_000;
export const DELAY_THRESHOLD_MIN = 12;
export const DEVIATION_M = 800;
export const ARRIVING_KM = 3;

export function pingIntervalMs(speedMps?: number | null) {
  return speedMps != null && speedMps < 1
    ? PING_IDLE_INTERVAL_MS
    : PING_MIN_INTERVAL_MS;
}

export function shouldAcceptPing(
  lastFixAt: Date | null | undefined,
  now: Date,
  speedMps?: number | null
) {
  if (!lastFixAt) return true;
  return now.getTime() - lastFixAt.getTime() >= pingIntervalMs(speedMps) - 1500;
}

export function delayMinutes(etaAt: Date, plannedArriveAt: Date | null) {
  if (!plannedArriveAt) return 0;
  return Math.max(
    0,
    Math.round((etaAt.getTime() - plannedArriveAt.getTime()) / 60_000)
  );
}

export type LiveDisplayStatus =
  | "AWAITING_DEPARTURE"
  | "EN_ROUTE"
  | "DELAYED"
  | "ARRIVING"
  | "ARRIVED"
  | "COMPLETED"
  | "STALE";

export function departureDelayMin(plannedDepartAt: Date, now: Date) {
  return Math.max(
    0,
    Math.round((now.getTime() - plannedDepartAt.getTime()) / 60_000)
  );
}

export function displayTrackingStatus(input: {
  dbStatus: string;
  remainingKm: number | null;
  delayMin: number;
  lastFixAt: Date | null;
  endedAt: Date | null;
  startedAt?: Date | null;
  plannedDepartAt?: Date | null;
  now?: Date;
}): LiveDisplayStatus {
  if (input.endedAt || input.dbStatus === "COMPLETED") return "COMPLETED";
  const now = input.now ?? new Date();
  if (
    !input.startedAt &&
    input.plannedDepartAt &&
    departureDelayMin(input.plannedDepartAt, now) >= DELAY_THRESHOLD_MIN
  ) {
    return "DELAYED";
  }
  if (
    input.lastFixAt &&
    now.getTime() - input.lastFixAt.getTime() > STALE_AFTER_MS &&
    (input.dbStatus === "EN_ROUTE" ||
      input.dbStatus === "DELAYED" ||
      input.dbStatus === "ARRIVING")
  ) {
    return "STALE";
  }
  if (
    input.remainingKm != null &&
    input.remainingKm <= ARRIVING_KM &&
    (input.dbStatus === "EN_ROUTE" || input.dbStatus === "DELAYED")
  ) {
    return "ARRIVING";
  }
  if (input.delayMin >= DELAY_THRESHOLD_MIN) return "DELAYED";
  if (input.dbStatus === "IDLE") return "AWAITING_DEPARTURE";
  return input.dbStatus as LiveDisplayStatus;
}
