/** Pure GPS queue helpers (no React). Used by the background task and tests. */

export type GpsQueuedPoint = {
  id: string;
  tripId: string;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  speedMps: number | null;
  heading: number | null;
  recordedAt: string;
};

export type GpsQueueState = {
  tripId: string | null;
  points: GpsQueuedPoint[];
};

export const GPS_QUEUE_MAX = 180;
export const GPS_IDLE_SPEED_MPS = 1;
export const GPS_IDLE_MIN_INTERVAL_MS = 40_000;
export const GPS_IDLE_MIN_DISTANCE_M = 25;

export function pointId(input: {
  tripId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
}) {
  const t = input.recordedAt.slice(0, 19);
  return `${input.tripId}:${t}:${input.latitude.toFixed(5)}:${input.longitude.toFixed(5)}`;
}

function haversineM(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
) {
  const toRad = (n: number) => (n * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function shouldSkipIdle(
  next: GpsQueuedPoint,
  last: GpsQueuedPoint | undefined
) {
  if (!last || last.tripId !== next.tripId) return false;
  const speed = next.speedMps;
  const moving = speed != null && speed >= GPS_IDLE_SPEED_MPS;
  if (moving) return false;
  const dt =
    new Date(next.recordedAt).getTime() - new Date(last.recordedAt).getTime();
  if (dt < GPS_IDLE_MIN_INTERVAL_MS) {
    const dist = haversineM(
      last.latitude,
      last.longitude,
      next.latitude,
      next.longitude
    );
    return dist < GPS_IDLE_MIN_DISTANCE_M;
  }
  return false;
}

export function mergeQueuedPoints(
  current: GpsQueueState,
  incoming: GpsQueuedPoint[]
): GpsQueueState {
  const tripId = incoming[0]?.tripId ?? current.tripId;
  const base =
    tripId && current.tripId && current.tripId !== tripId
      ? []
      : current.points.filter((p) => !tripId || p.tripId === tripId);
  const seen = new Set(base.map((p) => p.id));
  const extra: GpsQueuedPoint[] = [];
  let last = base[base.length - 1];
  for (const point of incoming) {
    if (seen.has(point.id)) continue;
    if (shouldSkipIdle(point, last)) continue;
    seen.add(point.id);
    extra.push(point);
    last = point;
  }
  const points = [...base, ...extra].sort(
    (a, b) =>
      new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
  );
  return {
    tripId: tripId ?? current.tripId,
    points: points.slice(-GPS_QUEUE_MAX),
  };
}

export function isHistoricalPing(recordedAt: string, now = Date.now()) {
  return now - new Date(recordedAt).getTime() > 120_000;
}
