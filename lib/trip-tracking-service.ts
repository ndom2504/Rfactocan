import type { TripTrackingStatus } from "@prisma/client";
import { mapboxAccessToken } from "@/lib/mapbox-server";
import { notifyUserBackground } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { parseRouteFromText, type RoutePath } from "@/lib/route-geo";
import { pickSosBookingId } from "@/lib/tracking-sos";
import {
  canDriverStartTracking,
  canRecordMilestone,
  canViewTripTracking,
  etaDelayBucket,
  isValidTrackingFix,
  PING_RETENTION_DAYS,
  trackingHref,
  tripTrackingEventKey,
  type CourseMilestone,
} from "@/lib/trip-tracking";
import { buildTrackingTrust } from "@/lib/trip-tracking-trust";
import {
  ARRIVING_KM,
  DELAY_THRESHOLD_MIN,
  DEVIATION_M,
  delayMinutes,
  departureDelayMin,
  displayTrackingStatus,
  distanceToPolylineM,
  etaFromRemaining,
  remainingKmTo,
  shouldAcceptPing,
  type LngLat,
} from "@/lib/trip-tracking-geo";
import { isPrismaUniqueConflict } from "@/lib/notify-idempotence";

const BOOKING_SELECT = {
  id: true,
  senderId: true,
  requestId: true,
  status: true,
  seatsCount: true,
} as const;

function parseLine(json: string | null | undefined): LngLat[] {
  try {
    const parsed = JSON.parse(json || "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (row): row is LngLat =>
        Array.isArray(row) &&
        row.length >= 2 &&
        Number.isFinite(row[0]) &&
        Number.isFinite(row[1])
    ) as LngLat[];
  } catch {
    return [];
  }
}

async function loadTrip(tripId: string) {
  return prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
        },
      },
      tracking: {
        include: {
          events: { select: { type: true }, take: 80 },
        },
      },
      bookings: {
        select: {
          ...BOOKING_SELECT,
          sender: { select: { displayName: true } },
          request: { select: { id: true, description: true } },
        },
      },
    },
  });
}

async function fetchRouteLine(route: RoutePath | null): Promise<LngLat[]> {
  if (!route) return [];
  if (route.coordinates && route.coordinates.length >= 2) {
    return route.coordinates;
  }
  const token = mapboxAccessToken();
  if (!token) {
    return [
      [route.from.lng, route.from.lat],
      [route.to.lng, route.to.lat],
    ];
  }
  try {
    const url = new URL(
      `https://api.mapbox.com/directions/v5/mapbox/driving/${route.from.lng},${route.from.lat};${route.to.lng},${route.to.lat}`
    );
    url.searchParams.set("access_token", token);
    url.searchParams.set("geometries", "geojson");
    url.searchParams.set("overview", "simplified");
    const res = await fetch(url.toString(), { cache: "no-store" });
    if (!res.ok) return [[route.from.lng, route.from.lat], [route.to.lng, route.to.lat]];
    const data = (await res.json()) as {
      routes?: Array<{ geometry?: { coordinates?: LngLat[] } }>;
    };
    const coords = data.routes?.[0]?.geometry?.coordinates;
    if (coords && coords.length >= 2) return coords;
  } catch (error) {
    console.error("[trip-tracking] directions", error);
  }
  return [
    [route.from.lng, route.from.lat],
    [route.to.lng, route.to.lat],
  ];
}

async function recordEvent(input: {
  trackingId: string;
  tripId: string;
  type: string;
  label: string;
  bucket?: string;
  meta?: Record<string, unknown>;
}) {
  const eventKey = tripTrackingEventKey(input.tripId, input.type, input.bucket);
  try {
    await prisma.tripTrackingEvent.create({
      data: {
        trackingId: input.trackingId,
        type: input.type,
        label: input.label,
        eventKey,
        metaJson: JSON.stringify(input.meta ?? {}),
      },
    });
    return eventKey;
  } catch (error) {
    if (isPrismaUniqueConflict(error)) return null;
    throw error;
  }
}

function notifyParties(
  tripId: string,
  senderIds: string[],
  driverId: string,
  message: { type: string; title: string; body: string; eventKey: string }
) {
  const unique = [...new Set(senderIds.filter((id) => id && id !== driverId))];
  for (const userId of unique) {
    notifyUserBackground({
      userId,
      type: message.type,
      title: message.title,
      body: message.body,
      href: trackingHref(tripId),
      eventKey: `${message.eventKey}:${userId}`,
    });
  }
}

export async function getTrackingSnapshot(
  tripId: string,
  session: { id: string; role: string }
) {
  const trip = await loadTrip(tripId);
  if (!trip) return { error: "not_found" as const };
  const allowed = canViewTripTracking({
    userId: session.id,
    isAdmin: session.role === "ADMIN",
    tripUserId: trip.userId,
    bookings: trip.bookings,
  });
  if (!allowed) return { error: "forbidden" as const };

  const route = parseRouteFromText(trip.notes);
  const row = trip.tracking;
  const isOwner = session.id === trip.userId;
  const canStart = canDriverStartTracking({
    isOwner,
    alreadyEnded: Boolean(row?.endedAt),
    bookings: trip.bookings,
  });
  const liveCount = trip.bookings.filter((b) =>
    ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(b.status)
  ).length;
  const parcelCount = trip.bookings.filter(
    (b) => b.requestId && ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(b.status)
  ).length;

  const display = displayTrackingStatus({
    dbStatus: row?.status ?? "IDLE",
    remainingKm: row?.remainingKm ?? null,
    delayMin: row?.delayMin ?? 0,
    lastFixAt: row?.lastFixAt ?? null,
    endedAt: row?.endedAt ?? null,
    startedAt: row?.startedAt ?? null,
    plannedDepartAt: trip.departAt,
  });

  const stale =
    display === "STALE" && row?.lastFixAt
      ? row.lastFixAt.toISOString()
      : null;

  notifyLateDeparture(
    tripId,
    trip.bookings.map((b) => b.senderId),
    trip.userId,
    trip.departAt,
    row?.startedAt
  );

  if (display === "STALE" && row) {
    const hour = (row.lastFixAt ?? new Date()).toISOString().slice(0, 13);
    const eventKey = tripTrackingEventKey(tripId, "STALE", hour);
    notifyParties(
      tripId,
      trip.bookings.map((b) => b.senderId),
      trip.userId,
      {
        type: "trip_tracking_stale",
        title: "Suivi temporairement indisponible",
        body: "La dernière position GPS n’est plus à jour. Ce n’est pas une position actuelle.",
        eventKey,
      }
    );
  }

  const eventTypes = row?.events?.map((e) => e.type) ?? [];
  const kind: "course" | "colis" =
    parcelCount &&
    !trip.bookings.some(
      (b) => !b.requestId && ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(b.status)
    )
      ? "colis"
      : "course";

  const viewerBooking =
    trip.bookings.find((b) => b.senderId === session.id) ?? null;

  return {
    error: null,
    snapshot: {
      tripId: trip.id,
      kind,
      status: display,
      canStart: canStart && (!row || !row.startedAt || display === "AWAITING_DEPARTURE"),
      canPing:
        isOwner &&
        Boolean(row?.startedAt) &&
        !row?.endedAt,
      canEnd: isOwner && Boolean(row?.startedAt) && !row?.endedAt,
      driver: {
        id: trip.user.id,
        displayName: trip.user.displayName,
        avatarUrl: trip.user.avatarUrl,
      },
      fromCity: route?.from.city ?? trip.fromCity,
      toCity: route?.to.city ?? trip.toCity,
      from: route?.from ?? null,
      to: route?.to ?? null,
      coordinates: parseLine(row?.routeGeometryJson),
      plannedDepartAt: trip.departAt.toISOString(),
      plannedArriveAt: trip.arriveAt?.toISOString() ?? null,
      startedAt: row?.startedAt?.toISOString() ?? null,
      endedAt: row?.endedAt?.toISOString() ?? null,
      etaAt: row?.etaAt?.toISOString() ?? null,
      remainingKm: row?.remainingKm ?? null,
      remainingMin: row?.remainingMin ?? null,
      delayMin: row?.delayMin ?? 0,
      lastLat: row?.lastLat ?? null,
      lastLng: row?.lastLng ?? null,
      lastFixAt: row?.lastFixAt?.toISOString() ?? null,
      lastFixStale: Boolean(stale),
      passengerCount: liveCount,
      parcelCount,
      helpBookingId: pickSosBookingId({
        userId: session.id,
        tripUserId: trip.userId,
        bookings: trip.bookings,
      }),
      atPickup: eventTypes.includes("AT_PICKUP"),
      boarded: eventTypes.includes("BOARDED"),
      canMarkAtPickup: canRecordMilestone({
        isOwner,
        alreadyEnded: Boolean(row?.endedAt),
        kind,
        milestone: "AT_PICKUP",
        existingTypes: eventTypes,
      }),
      canMarkBoarded: canRecordMilestone({
        isOwner,
        alreadyEnded: Boolean(row?.endedAt),
        kind,
        milestone: "BOARDED",
        existingTypes: eventTypes,
      }),
      viewerBookingStatus: viewerBooking?.status ?? null,
      trust: buildTrackingTrust({
        kind,
        status: display,
        bookingStatus: viewerBooking?.status ?? null,
        driverName: trip.user.displayName,
        lastLat: row?.lastLat ?? null,
        lastLng: row?.lastLng ?? null,
        lastFixAt: row?.lastFixAt?.toISOString() ?? null,
        lastFixStale: Boolean(stale),
        remainingKm: row?.remainingKm ?? null,
        remainingMin: row?.remainingMin ?? null,
        etaAt: row?.etaAt?.toISOString() ?? null,
        delayMin: row?.delayMin ?? 0,
        plannedDepartAt: trip.departAt.toISOString(),
        plannedArriveAt: trip.arriveAt?.toISOString() ?? null,
        startedAt: row?.startedAt?.toISOString() ?? null,
        endedAt: row?.endedAt?.toISOString() ?? null,
        atPickup: eventTypes.includes("AT_PICKUP"),
        boarded: eventTypes.includes("BOARDED"),
      }),
    },
  };
}

function notifyLateDeparture(
  tripId: string,
  senderIds: string[],
  driverId: string,
  plannedDepartAt: Date,
  startedAt: Date | null | undefined
) {
  if (startedAt) return;
  const lateMin = departureDelayMin(plannedDepartAt, new Date());
  if (lateMin < DELAY_THRESHOLD_MIN) return;
  const eventKey = tripTrackingEventKey(
    tripId,
    "DEPARTURE_DELAY",
    etaDelayBucket(lateMin)
  );
  notifyParties(tripId, senderIds, driverId, {
    type: "trip_tracking_depart_delay",
    title: "Départ en retard",
    body: `Le départ accuse environ ${lateMin} min de retard. L’heure d’arrivée sera actualisée au démarrage.`,
    eventKey,
  });
}

export async function startTripTracking(
  tripId: string,
  session: { id: string; role: string },
  ping?: { latitude: number; longitude: number; accuracyM?: number | null }
) {
  const trip = await loadTrip(tripId);
  if (!trip) return { error: "not_found" as const };
  if (trip.userId !== session.id && session.role !== "ADMIN") {
    return { error: "forbidden" as const };
  }
  const canStart = canDriverStartTracking({
    isOwner: trip.userId === session.id || session.role === "ADMIN",
    alreadyEnded: Boolean(trip.tracking?.endedAt),
    bookings: trip.bookings,
  });
  if (!canStart) return { error: "cannot_start" as const };
  if (trip.tracking?.startedAt && !trip.tracking.endedAt) {
    return { error: "already_started" as const };
  }
  if (!isValidTrackingFix(ping ?? {})) {
    return { error: "gps_required" as const };
  }

  const route = parseRouteFromText(trip.notes);
  const line = await fetchRouteLine(route);
  const now = new Date();
  const lat = ping!.latitude;
  const lng = ping!.longitude;
  let remainingKm: number | null = null;
  let remainingMin: number | null = null;
  let etaAt: Date | null = trip.arriveAt;
  if (lat != null && lng != null && route) {
    remainingKm = remainingKmTo(lat, lng, route.to.lat, route.to.lng);
    remainingMin = etaFromRemaining(remainingKm);
    etaAt = new Date(now.getTime() + remainingMin * 60_000);
  }

  const row = await prisma.tripTracking.upsert({
    where: { tripId },
    create: {
      tripId,
      status: "EN_ROUTE",
      startedAt: now,
      plannedDepartAt: trip.departAt,
      plannedArriveAt: trip.arriveAt,
      etaAt,
      remainingKm,
      remainingMin,
      lastLat: lat,
      lastLng: lng,
      lastAccuracyM: ping?.accuracyM ?? null,
      lastFixAt: lat != null ? now : null,
      routeGeometryJson: JSON.stringify(line),
    },
    update: {
      status: "EN_ROUTE",
      startedAt: now,
      endedAt: null,
      etaAt,
      remainingKm,
      remainingMin,
      lastLat: lat,
      lastLng: lng,
      lastAccuracyM: ping?.accuracyM ?? null,
      lastFixAt: lat != null ? now : null,
      routeGeometryJson: JSON.stringify(line),
      delayMin: 0,
    },
  });

  const eventKey = await recordEvent({
    trackingId: row.id,
    tripId,
    type: "DEPARTURE",
    label: "Départ confirmé",
  });
  if (eventKey) {
    notifyParties(
      tripId,
      trip.bookings.map((b) => b.senderId),
      trip.userId,
      {
        type: "trip_tracking_start",
        title: "Votre trajet a démarré",
        body: `${trip.fromCity} → ${trip.toCity}. Le suivi GPS est actif.`,
        eventKey,
      }
    );
  }

  return getTrackingSnapshot(tripId, session);
}

export async function pingTripTracking(
  tripId: string,
  session: { id: string },
  ping: {
    latitude: number;
    longitude: number;
    accuracyM?: number | null;
    heading?: number | null;
    speedMps?: number | null;
    recordedAt?: string | null;
  }
) {
  const trip = await loadTrip(tripId);
  if (!trip) return { error: "not_found" as const };
  if (trip.userId !== session.id) return { error: "forbidden" as const };
  const row = trip.tracking;
  if (!row?.startedAt || row.endedAt) return { error: "not_active" as const };

  const recordedAt = ping.recordedAt ? new Date(ping.recordedAt) : new Date();
  if (Number.isNaN(recordedAt.getTime())) {
    return { error: "invalid" as const };
  }
  if (!shouldAcceptPing(row.lastFixAt, recordedAt, ping.speedMps)) {
    return getTrackingSnapshot(tripId, { id: session.id, role: "SENDER" });
  }

  const route = parseRouteFromText(trip.notes);
  const line = parseLine(row.routeGeometryJson);
  const dest = route?.to;
  let remainingKm = row.remainingKm;
  let remainingMin = row.remainingMin;
  let etaAt = row.etaAt;
  let offRouteM = row.offRouteM;
  if (dest) {
    remainingKm = remainingKmTo(
      ping.latitude,
      ping.longitude,
      dest.lat,
      dest.lng
    );
    remainingMin = etaFromRemaining(remainingKm, ping.speedMps);
    etaAt = new Date(recordedAt.getTime() + remainingMin * 60_000);
  }
  if (line.length >= 2) {
    offRouteM = distanceToPolylineM(ping.latitude, ping.longitude, line);
  }
  const delayMin = etaAt
    ? delayMinutes(etaAt, row.plannedArriveAt)
    : row.delayMin;

  let status: TripTrackingStatus = "EN_ROUTE";
  if (remainingKm != null && remainingKm <= ARRIVING_KM) status = "ARRIVING";
  else if (delayMin >= DELAY_THRESHOLD_MIN) status = "DELAYED";

  await prisma.$transaction([
    prisma.tripTrackingPing.create({
      data: {
        trackingId: row.id,
        latitude: ping.latitude,
        longitude: ping.longitude,
        accuracyM: ping.accuracyM ?? null,
        heading: ping.heading ?? null,
        speedMps: ping.speedMps ?? null,
        recordedAt,
      },
    }),
    prisma.tripTracking.update({
      where: { id: row.id },
      data: {
        status,
        remainingKm,
        remainingMin,
        etaAt,
        delayMin,
        offRouteM,
        lastLat: ping.latitude,
        lastLng: ping.longitude,
        lastAccuracyM: ping.accuracyM ?? null,
        lastHeading: ping.heading ?? null,
        lastSpeedMps: ping.speedMps ?? null,
        lastFixAt: recordedAt,
      },
    }),
  ]);

  const cutoff = new Date(
    Date.now() - PING_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );
  await prisma.tripTrackingPing.deleteMany({
    where: { trackingId: row.id, recordedAt: { lt: cutoff } },
  });

  if (status === "ARRIVING") {
    const eventKey = await recordEvent({
      trackingId: row.id,
      tripId,
      type: "ARRIVING",
      label: "Arrivée imminente",
    });
    if (eventKey) {
      notifyParties(tripId, trip.bookings.map((b) => b.senderId), trip.userId, {
        type: "trip_tracking_arriving",
        title: "Arrivée imminente",
        body: `Le véhicule approche ${trip.toCity}.`,
        eventKey,
      });
    }
  } else if (delayMin >= DELAY_THRESHOLD_MIN) {
    const bucket = etaDelayBucket(delayMin);
    const eventKey = await recordEvent({
      trackingId: row.id,
      tripId,
      type: "DELAY_ETA",
      label: `Retard estimé ${delayMin} min`,
      bucket,
      meta: { delayMin },
    });
    if (eventKey) {
      const when = etaAt
        ? etaAt.toLocaleTimeString("fr-CA", {
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      notifyParties(tripId, trip.bookings.map((b) => b.senderId), trip.userId, {
        type: "trip_tracking_delay",
        title: "Retard détecté",
        body: when
          ? `L’arrivée est maintenant estimée à ${when} (retard d’environ ${delayMin} min).`
          : `Un retard d’environ ${delayMin} min est détecté.`,
        eventKey,
      });
    }
  }

  if (offRouteM != null && offRouteM > DEVIATION_M) {
    const hour = recordedAt.toISOString().slice(0, 13);
    const eventKey = await recordEvent({
      trackingId: row.id,
      tripId,
      type: "DEVIATION",
      label: "Écart d’itinéraire",
      bucket: hour,
      meta: { offRouteM: Math.round(offRouteM) },
    });
    if (eventKey && delayMin >= DELAY_THRESHOLD_MIN) {
      notifyParties(tripId, trip.bookings.map((b) => b.senderId), trip.userId, {
        type: "trip_tracking_deviation",
        title: "Itinéraire mis à jour",
        body: "Un écart par rapport au parcours initial a un impact sur l’heure d’arrivée.",
        eventKey,
      });
    }
  }

  return getTrackingSnapshot(tripId, { id: session.id, role: "SENDER" });
}

export async function recordTripMilestone(
  tripId: string,
  session: { id: string; role: string },
  milestone: CourseMilestone
) {
  const trip = await loadTrip(tripId);
  if (!trip) return { error: "not_found" as const };
  if (trip.userId !== session.id && session.role !== "ADMIN") {
    return { error: "forbidden" as const };
  }
  const parcelCount = trip.bookings.filter(
    (b) => b.requestId && ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(b.status)
  ).length;
  const kind: "course" | "colis" =
    parcelCount &&
    !trip.bookings.some(
      (b) => !b.requestId && ["ACCEPTED", "HANDED_OVER", "IN_TRANSIT"].includes(b.status)
    )
      ? "colis"
      : "course";
  const existingTypes = trip.tracking?.events?.map((e) => e.type) ?? [];
  if (
    !canRecordMilestone({
      isOwner: true,
      alreadyEnded: Boolean(trip.tracking?.endedAt),
      kind,
      milestone,
      existingTypes,
    })
  ) {
    return { error: "invalid" as const };
  }

  let trackingId = trip.tracking?.id;
  if (!trackingId) {
    const created = await prisma.tripTracking.create({
      data: {
        tripId,
        status: "AWAITING_DEPARTURE",
        plannedDepartAt: trip.departAt,
        plannedArriveAt: trip.arriveAt,
      },
    });
    trackingId = created.id;
  }

  const labels: Record<CourseMilestone, string> = {
    AT_PICKUP: "Conducteur arrivé au point de départ",
    BOARDED: "Passager embarqué",
  };
  const eventKey = await recordEvent({
    trackingId,
    tripId,
    type: milestone,
    label: labels[milestone],
  });
  if (eventKey) {
    notifyParties(
      tripId,
      trip.bookings.map((b) => b.senderId),
      trip.userId,
      {
        type:
          milestone === "AT_PICKUP"
            ? "trip_tracking_at_pickup"
            : "trip_tracking_boarded",
        title: labels[milestone],
        body:
          milestone === "AT_PICKUP"
            ? `${trip.fromCity} : le conducteur est sur place.`
            : `Le trajet ${trip.fromCity} → ${trip.toCity} peut démarrer.`,
        eventKey,
      }
    );
  }
  return getTrackingSnapshot(tripId, session);
}

export async function endTripTracking(
  tripId: string,
  session: { id: string; role: string }
) {
  const trip = await loadTrip(tripId);
  if (!trip) return { error: "not_found" as const };
  if (trip.userId !== session.id && session.role !== "ADMIN") {
    return { error: "forbidden" as const };
  }
  const row = trip.tracking;
  if (!row?.startedAt || row.endedAt) return { error: "not_active" as const };

  const now = new Date();
  await prisma.tripTracking.update({
    where: { id: row.id },
    data: {
      status: "COMPLETED",
      endedAt: now,
      remainingKm: 0,
      remainingMin: 0,
    },
  });
  const eventKey = await recordEvent({
    trackingId: row.id,
    tripId,
    type: "ENDED",
    label: "Trajet terminé",
  });
  if (eventKey) {
    notifyParties(tripId, trip.bookings.map((b) => b.senderId), trip.userId, {
      type: "trip_tracking_end",
      title: "Trajet terminé",
      body: `${trip.fromCity} → ${trip.toCity}. Le suivi GPS est arrêté.`,
      eventKey,
    });
  }
  return getTrackingSnapshot(tripId, session);
}
