import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { AppState, Platform } from "react-native";
import { api } from "@/lib/api";
import { pointId, type GpsQueuedPoint } from "@/lib/gps-queue";
import {
  clearGpsQueue,
  enqueueGpsPoints,
  peekGpsQueue,
  removeGpsPoints,
  setGpsQueueTrip,
  takeGpsBatch,
} from "@/lib/gps-queue-store";
import { isExpoGo } from "@/lib/push";

export const LOCATION_TASK_NAME = "RFACTO_BACKGROUND_LOCATION";

export type GpsCollectorStatus =
  | "ready"
  | "permission_denied"
  | "unavailable"
  | "active"
  | "sync_pending"
  | "interrupted"
  | "expo_go";

type CollectorState = {
  status: GpsCollectorStatus;
  queued: number;
  tripId: string | null;
  lastError: string | null;
};

const listeners = new Set<(state: CollectorState) => void>();
let collector: CollectorState = {
  status: "ready",
  queued: 0,
  tripId: null,
  lastError: null,
};

function emit(partial: Partial<CollectorState>) {
  collector = { ...collector, ...partial };
  for (const listener of listeners) listener(collector);
}

export function getGpsCollectorState() {
  return collector;
}

export function subscribeGpsCollector(listener: (state: CollectorState) => void) {
  listeners.add(listener);
  listener(collector);
  return () => {
    listeners.delete(listener);
  };
}

function locationToPoint(
  tripId: string,
  loc: Location.LocationObject
): GpsQueuedPoint | null {
  const { coords, timestamp } = loc;
  if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    return null;
  }
  if (Math.abs(coords.latitude) < 1e-5 && Math.abs(coords.longitude) < 1e-5) {
    return null;
  }
  const recordedAt = new Date(timestamp || Date.now()).toISOString();
  return {
    id: pointId({
      tripId,
      latitude: coords.latitude,
      longitude: coords.longitude,
      recordedAt,
    }),
    tripId,
    latitude: coords.latitude,
    longitude: coords.longitude,
    accuracyM: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
    speedMps: Number.isFinite(coords.speed) ? coords.speed : null,
    heading: Number.isFinite(coords.heading) ? coords.heading : null,
    recordedAt,
  };
}

let flushing = false;

export async function flushGpsQueue() {
  if (flushing) return;
  flushing = true;
  try {
    const { tripId, batch } = await takeGpsBatch(15);
    if (!tripId || !batch.length) {
      const peek = await peekGpsQueue();
      emit({
        queued: peek.points.length,
        tripId: peek.tripId,
        status:
          collector.status === "sync_pending" && peek.points.length === 0
            ? "active"
            : peek.points.length
              ? "sync_pending"
              : collector.status,
      });
      return;
    }
    emit({
      status: "sync_pending",
      queued: (await peekGpsQueue()).points.length,
      tripId,
    });
    const sent: string[] = [];
    for (const point of batch) {
      try {
        await api(`/api/trips/${point.tripId}/tracking`, {
          method: "POST",
          body: JSON.stringify({
            action: "ping",
            latitude: point.latitude,
            longitude: point.longitude,
            accuracyM: point.accuracyM,
            heading: point.heading,
            speedMps: point.speedMps,
            recordedAt: point.recordedAt,
          }),
        });
        sent.push(point.id);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (
          message.includes("Aucun suivi GPS actif") ||
          message.includes("Interdit") ||
          message.includes("introuvable")
        ) {
          await stopBackgroundTracking();
          return;
        }
        emit({
          status: "sync_pending",
          lastError: "Synchronisation en attente (réseau).",
        });
        break;
      }
    }
    if (sent.length) await removeGpsPoints(sent);
    const peek = await peekGpsQueue();
    emit({
      queued: peek.points.length,
      tripId: peek.tripId,
      status: peek.points.length ? "sync_pending" : "active",
      lastError: peek.points.length ? collector.lastError : null,
    });
    if (peek.points.length) {
      setTimeout(() => {
        void flushGpsQueue();
      }, 800);
    }
  } finally {
    flushing = false;
  }
}

async function ingestLocations(locations: Location.LocationObject[]) {
  const session = await peekGpsQueue();
  const tripId = session.tripId;
  if (!tripId) return;
  const points = locations
    .map((loc) => locationToPoint(tripId, loc))
    .filter((p): p is GpsQueuedPoint => Boolean(p));
  if (!points.length) return;
  const next = await enqueueGpsPoints(points);
  emit({
    queued: next.points.length,
    tripId,
    status: "sync_pending",
  });
  await flushGpsQueue();
}

if (Platform.OS !== "web") {
  TaskManager.defineTask(
    LOCATION_TASK_NAME,
    async ({
      data,
      error,
    }: {
      data?: { locations?: Location.LocationObject[] };
      error?: { message?: string } | null;
    }) => {
      if (error) {
        emit({
          status: "interrupted",
          lastError: error.message || "Tâche GPS interrompue.",
        });
        return;
      }
      const locations = data?.locations ?? [];
      if (!locations.length) return;
      await ingestLocations(locations);
    }
  );
}

function trackingOptions(): Location.LocationTaskOptions {
  return {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 10_000,
    distanceInterval: 40,
    deferredUpdatesInterval: 10_000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    activityType: Location.ActivityType.AutomotiveNavigation,
    foregroundService: {
      notificationTitle: "Rfacto — suivi GPS",
      notificationBody:
        "Position partagée avec le client jusqu’à la fin du trajet.",
      notificationColor: "#28541D",
      killServiceOnDestroy: false,
    },
  };
}

export async function ensureBackgroundTracking(tripId: string) {
  if (Platform.OS === "web") {
    emit({ status: "unavailable", tripId, lastError: "GPS arrière-plan indisponible sur le web." });
    return { ok: false as const, status: "unavailable" as const };
  }
  if (isExpoGo()) {
    emit({
      status: "expo_go",
      tripId,
      lastError: "Le GPS arrière-plan exige un build natif (pas Expo Go).",
    });
    return { ok: false as const, status: "expo_go" as const };
  }

  const services = await Location.hasServicesEnabledAsync();
  if (!services) {
    emit({ status: "unavailable", tripId, lastError: "GPS du téléphone désactivé." });
    return { ok: false as const, status: "unavailable" as const };
  }

  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") {
    emit({
      status: "permission_denied",
      tripId,
      lastError: "Permission de localisation refusée.",
    });
    return { ok: false as const, status: "permission_denied" as const };
  }

  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => ({
    status: "denied" as const,
  }));
  if (bg.status !== "granted") {
    emit({
      lastError:
        "Permission « toujours » refusée : le suivi peut s’arrêter écran verrouillé.",
    });
  }

  await setGpsQueueTrip(tripId);
  const started = await Location.hasStartedLocationUpdatesAsync(
    LOCATION_TASK_NAME
  ).catch(() => false);
  if (!started) {
    await Location.startLocationUpdatesAsync(
      LOCATION_TASK_NAME,
      trackingOptions()
    );
  }
  emit({
    status: "active",
    tripId,
    lastError: bg.status === "granted" ? null : collector.lastError,
  });
  void flushGpsQueue();
  return { ok: true as const, status: "active" as const };
}

export async function stopBackgroundTracking() {
  try {
    const started = await Location.hasStartedLocationUpdatesAsync(
      LOCATION_TASK_NAME
    ).catch(() => false);
    if (started) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
    }
  } catch {
    /* already stopped */
  }
  await clearGpsQueue();
  emit({
    status: "ready",
    tripId: null,
    queued: 0,
    lastError: null,
  });
}

export async function resumeBackgroundTrackingIfNeeded() {
  if (Platform.OS === "web" || isExpoGo()) return;
  const session = await peekGpsQueue();
  if (!session.tripId) return;
  try {
    await ensureBackgroundTracking(session.tripId);
  } catch {
    emit({
      status: "interrupted",
      tripId: session.tripId,
      lastError: "Reprise du suivi GPS impossible.",
    });
  }
}

export async function readValidFix() {
  if (isExpoGo()) {
    throw new Error("GPS arrière-plan indisponible dans Expo Go. Utilisez un build EAS.");
  }
  const services = await Location.hasServicesEnabledAsync();
  if (!services) throw new Error("Activez le GPS du téléphone.");
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== "granted") throw new Error("Permission GPS refusée");
  const pos = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.Balanced,
  });
  const lat = pos.coords.latitude;
  const lng = pos.coords.longitude;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("Position GPS indisponible");
  }
  if (Math.abs(lat) < 1e-5 && Math.abs(lng) < 1e-5) {
    throw new Error("Position GPS invalide");
  }
  if (pos.coords.accuracy != null && pos.coords.accuracy > 2000) {
    throw new Error("Précision GPS insuffisante. Sortez à découvert et réessayez.");
  }
  return pos;
}

if (Platform.OS !== "web") {
  AppState.addEventListener("change", (state) => {
    if (state === "active") void flushGpsQueue();
  });
}
