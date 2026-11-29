import { File, Paths } from "expo-file-system";
import {
  mergeQueuedPoints,
  type GpsQueueState,
  type GpsQueuedPoint,
} from "@/lib/gps-queue";

const FILE_NAME = "rfacto-gps-queue.json";

function queueFile() {
  return new File(Paths.document, FILE_NAME);
}

async function readRaw(): Promise<GpsQueueState> {
  try {
    const file = queueFile();
    if (!file.exists) return { tripId: null, points: [] };
    const text = await file.text();
    const parsed = JSON.parse(text) as GpsQueueState;
    if (!parsed || !Array.isArray(parsed.points)) {
      return { tripId: null, points: [] };
    }
    return {
      tripId: parsed.tripId ?? null,
      points: parsed.points,
    };
  } catch {
    return { tripId: null, points: [] };
  }
}

async function writeRaw(state: GpsQueueState) {
  const file = queueFile();
  const payload = JSON.stringify(state);
  try {
    if (!file.exists) file.create();
    await file.write(payload);
  } catch {
    try {
      file.create();
      await file.write(payload);
    } catch {
      /* sandbox full — drop */
    }
  }
}

let lock: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn, fn);
  lock = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export function enqueueGpsPoints(points: GpsQueuedPoint[]) {
  return withLock(async () => {
    if (!points.length) return readRaw();
    const current = await readRaw();
    const next = mergeQueuedPoints(current, points);
    await writeRaw(next);
    return next;
  });
}

export function setGpsQueueTrip(tripId: string | null) {
  return withLock(async () => {
    const current = await readRaw();
    const next: GpsQueueState = {
      tripId,
      points:
        tripId && current.tripId === tripId
          ? current.points
          : [],
    };
    await writeRaw(next);
    return next;
  });
}

export function peekGpsQueue() {
  return withLock(() => readRaw());
}

export function takeGpsBatch(limit = 20) {
  return withLock(async () => {
    const current = await readRaw();
    const batch = current.points.slice(0, limit);
    return { tripId: current.tripId, batch };
  });
}

export function removeGpsPoints(ids: string[]) {
  return withLock(async () => {
    const drop = new Set(ids);
    const current = await readRaw();
    const next: GpsQueueState = {
      tripId: current.tripId,
      points: current.points.filter((p) => !drop.has(p.id)),
    };
    await writeRaw(next);
    return next;
  });
}

export function clearGpsQueue() {
  return withLock(async () => {
    const next: GpsQueueState = { tripId: null, points: [] };
    await writeRaw(next);
    return next;
  });
}
