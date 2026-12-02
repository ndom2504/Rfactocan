import { scheduleBackground } from "@/lib/schedule";
import { prisma } from "@/lib/prisma";
import { lyftFromRequest, lyftFromTripNotes } from "@/lib/lyft";
import { parseRouteFromText } from "@/lib/route-geo";
import {
  DISPATCH_WAVE_PLAN,
  MAX_OFFERS_PER_WAVE,
  fitsDispatchWave,
  nextWave,
  waveRule,
  type DispatchCandidate,
  type DispatchJobKind,
  type DispatchListing,
} from "@/lib/dispatch-match";

type TripRow = {
  id: string;
  userId: string;
  fromCountry: string;
  fromCity: string;
  toCountry: string;
  toCity: string;
  weightKg: number;
  departAt: Date;
  notes: string | null;
  status: string;
  archivedAt: Date | null;
};

type RequestRow = {
  id: string;
  userId: string;
  fromCountry: string;
  fromCity: string;
  toCountry: string;
  toCity: string;
  weightKg: number;
  desiredDate: Date | null;
  orderSide: string | null;
  description: string;
  status: string;
  archivedAt: Date | null;
};

function jobKindForTrip(notes: string | null): DispatchJobKind {
  return lyftFromTripNotes(notes).kind === "course"
    ? "COURSE_DRIVER"
    : "PARCEL_TRIP";
}

function jobKindForRequest(
  orderSide: string | null,
  description: string
): DispatchJobKind {
  return lyftFromRequest(orderSide, description).kind === "course"
    ? "COURSE_PASSENGER"
    : "PARCEL_REQUEST";
}

function laneForKind(kind: DispatchJobKind): "course" | "colis" {
  return kind.startsWith("COURSE") ? "course" : "colis";
}

function exclusiveForKind(kind: DispatchJobKind) {
  return kind === "COURSE_PASSENGER" || kind === "PARCEL_REQUEST";
}

function listingHref(listingType: string, listingId: string) {
  return listingType === "trip" ? `/trips/${listingId}` : `/requests/${listingId}`;
}

async function resolvePickup(
  country: string,
  city: string,
  encoded?: string | null
): Promise<{ lat: number; lng: number } | null> {
  const route = parseRouteFromText(encoded);
  if (route && Number.isFinite(route.from.lat) && Number.isFinite(route.from.lng)) {
    return { lat: route.from.lat, lng: route.from.lng };
  }
  const countryTrim = country.trim();
  const cityTrim = city.trim();
  if (!countryTrim || !cityTrim) return null;
  const codeGuess = countryTrim.length === 2 ? countryTrim.toUpperCase() : null;
  const row = await prisma.city.findFirst({
    where: {
      active: true,
      name: { equals: cityTrim, mode: "insensitive" },
      OR: [
        ...(codeGuess ? [{ countryCode: codeGuess }] : []),
        { country: { name: { equals: countryTrim, mode: "insensitive" } } },
        { countryCode: { equals: countryTrim, mode: "insensitive" } },
      ],
      latitude: { not: null },
      longitude: { not: null },
    },
    select: { latitude: true, longitude: true },
  });
  if (!row?.latitude || !row?.longitude) return null;
  return { lat: row.latitude, lng: row.longitude };
}

async function listingStillOpen(job: {
  listingType: string;
  listingId: string;
  kind: string;
}) {
  if (job.listingType === "trip") {
    const trip = await prisma.trip.findUnique({
      where: { id: job.listingId },
      select: { status: true, archivedAt: true, notes: true },
    });
    if (!trip || trip.archivedAt) return false;
    if (job.kind === "COURSE_DRIVER" && trip.status !== "OPEN") return false;
    if (trip.status === "CANCELLED" || trip.status === "COMPLETED") return false;
    return true;
  }
  const request = await prisma.parcelRequest.findUnique({
    where: { id: job.listingId },
    select: { status: true, archivedAt: true },
  });
  return Boolean(
    request && !request.archivedAt && request.status === "OPEN"
  );
}

async function loadListing(
  listingType: "trip" | "request",
  listingId: string
): Promise<DispatchListing | null> {
  if (listingType === "trip") {
    const trip = await prisma.trip.findUnique({ where: { id: listingId } });
    if (!trip) return null;
    const pickup = await resolvePickup(
      trip.fromCountry,
      trip.fromCity,
      trip.notes
    );
    return {
      fromCountry: trip.fromCountry,
      fromCity: trip.fromCity,
      toCountry: trip.toCountry,
      toCity: trip.toCity,
      weightKg: trip.weightKg,
      departAt: trip.departAt,
      pickupLat: pickup?.lat ?? null,
      pickupLng: pickup?.lng ?? null,
    };
  }
  const request = await prisma.parcelRequest.findUnique({
    where: { id: listingId },
  });
  if (!request) return null;
  const pickup = await resolvePickup(
    request.fromCountry,
    request.fromCity,
    request.description
  );
  return {
    fromCountry: request.fromCountry,
    fromCity: request.fromCity,
    toCountry: request.toCountry,
    toCity: request.toCity,
    weightKg: request.weightKg,
    desiredDate: request.desiredDate,
    pickupLat: pickup?.lat ?? null,
    pickupLng: pickup?.lng ?? null,
  };
}

async function loadCandidates(input: {
  kind: DispatchJobKind;
  ownerId: string;
  excludeUserIds: string[];
}): Promise<DispatchCandidate[]> {
  const now = new Date();
  const lane = laneForKind(input.kind);
  const untilField =
    lane === "course" ? "courseAvailableUntil" : "colisAvailableUntil";
  const users = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      id: { notIn: [input.ownerId, ...input.excludeUserIds] },
      [untilField]: { gt: now },
    },
    select: {
      id: true,
      lastLat: true,
      lastLng: true,
      lastLocationAt: true,
      trips: {
        where: { status: { in: ["OPEN", "FULL"] }, archivedAt: null },
        select: {
          fromCountry: true,
          fromCity: true,
          toCountry: true,
          toCity: true,
          weightKg: true,
          departAt: true,
          notes: true,
        },
        take: 20,
      },
      parcelRequests: {
        where: { status: "OPEN", archivedAt: null, needType: "PARCEL" },
        select: {
          fromCountry: true,
          fromCity: true,
          toCountry: true,
          toCity: true,
          weightKg: true,
          desiredDate: true,
          orderSide: true,
          description: true,
        },
        take: 20,
      },
    },
    take: 200,
  });

  const wantTrips =
    input.kind === "COURSE_PASSENGER" || input.kind === "PARCEL_REQUEST";
  const wantCourse = input.kind.startsWith("COURSE");

  return users.map((user) => {
    const listings = wantTrips
      ? user.trips
          .filter((trip) => {
            const kind = lyftFromTripNotes(trip.notes).kind;
            return wantCourse ? kind === "course" : kind === "colis";
          })
          .map((trip) => ({
            fromCountry: trip.fromCountry,
            fromCity: trip.fromCity,
            toCountry: trip.toCountry,
            toCity: trip.toCity,
            weightKg: trip.weightKg,
            departAt: trip.departAt,
          }))
      : user.parcelRequests
          .filter((row) => {
            const kind = lyftFromRequest(row.orderSide, row.description).kind;
            return wantCourse ? kind === "course" : kind === "colis";
          })
          .map((row) => ({
            fromCountry: row.fromCountry,
            fromCity: row.fromCity,
            toCountry: row.toCountry,
            toCity: row.toCity,
            weightKg: row.weightKg,
            departAt: row.desiredDate,
          }));
    return {
      id: user.id,
      lastLat: user.lastLat,
      lastLng: user.lastLng,
      lastLocationAt: user.lastLocationAt,
      listings,
    };
  });
}

async function runWave(jobId: string) {
  const job = await prisma.dispatchJob.findUnique({
    where: { id: jobId },
    include: { offers: { select: { userId: true, status: true } } },
  });
  if (!job || job.status !== "OPEN") return { offered: 0 };

  const listing = await loadListing(
    job.listingType as "trip" | "request",
    job.listingId
  );
  if (!listing) {
    await prisma.dispatchJob.update({
      where: { id: job.id },
      data: { status: "CANCELLED" },
    });
    return { offered: 0 };
  }

  const already = new Set(job.offers.map((row) => row.userId));
  const candidates = await loadCandidates({
    kind: job.kind as DispatchJobKind,
    ownerId: job.ownerId,
    excludeUserIds: [...already],
  });
  const candidateListingsAreTrips =
    job.kind === "COURSE_PASSENGER" || job.kind === "PARCEL_REQUEST";
  const matched = candidates
    .filter((candidate) =>
      fitsDispatchWave({
        listing,
        candidate,
        wave: job.wave,
        candidateListingsAreTrips,
      })
    )
    .slice(0, MAX_OFFERS_PER_WAVE);

  if (matched.length) {
    await prisma.dispatchOffer.createMany({
      data: matched.map((candidate) => ({
        jobId: job.id,
        userId: candidate.id,
        wave: job.wave,
        expiresAt: job.waveExpiresAt,
        status: "OFFERED",
      })),
      skipDuplicates: true,
    });
  }
  return { offered: matched.length };
}

async function ensureJob(input: {
  kind: DispatchJobKind;
  listingType: "trip" | "request";
  listingId: string;
  ownerId: string;
}) {
  const existing = await prisma.dispatchJob.findUnique({
    where: {
      listingType_listingId_kind: {
        listingType: input.listingType,
        listingId: input.listingId,
        kind: input.kind,
      },
    },
  });
  if (existing) return existing;

  const rule = waveRule(1);
  const now = new Date();
  return prisma.dispatchJob.create({
    data: {
      kind: input.kind,
      listingType: input.listingType,
      listingId: input.listingId,
      ownerId: input.ownerId,
      exclusive: exclusiveForKind(input.kind),
      wave: 1,
      radiusKm: rule.radiusKm,
      status: "OPEN",
      waveStartedAt: now,
      waveExpiresAt: new Date(now.getTime() + rule.durationMs),
    },
  });
}

export async function startDispatchForTrip(trip: TripRow) {
  if (trip.archivedAt || trip.status === "CANCELLED") return;
  const kind = jobKindForTrip(trip.notes);
  if (kind === "COURSE_DRIVER" && trip.status !== "OPEN") return;
  const job = await ensureJob({
    kind,
    listingType: "trip",
    listingId: trip.id,
    ownerId: trip.userId,
  });
  if (job.wave === 1 && job.status === "OPEN") {
    await runWave(job.id);
  }
}

export async function startDispatchForRequest(request: RequestRow) {
  if (request.archivedAt || request.status !== "OPEN") return;
  const kind = jobKindForRequest(request.orderSide, request.description);
  const job = await ensureJob({
    kind,
    listingType: "request",
    listingId: request.id,
    ownerId: request.userId,
  });
  if (job.wave === 1 && job.status === "OPEN") {
    await runWave(job.id);
  }
}

export function startDispatchForTripBackground(trip: TripRow) {
  scheduleBackground(startDispatchForTrip(trip));
}

export function startDispatchForRequestBackground(request: RequestRow) {
  scheduleBackground(startDispatchForRequest(request));
}

export async function tickDispatchJobs(limit = 25) {
  const now = new Date();
  const expiredOffers = await prisma.dispatchOffer.updateMany({
    where: { status: "OFFERED", expiresAt: { lte: now } },
    data: { status: "EXPIRED" },
  });

  const jobs = await prisma.dispatchJob.findMany({
    where: { status: "OPEN", waveExpiresAt: { lte: now } },
    include: {
      offers: { select: { status: true } },
    },
    orderBy: { waveExpiresAt: "asc" },
    take: limit,
  });

  let advanced = 0;
  let fulfilled = 0;
  let cancelled = 0;
  let expiredJobs = 0;

  for (const job of jobs) {
    if (job.offers.some((row) => row.status === "ACCEPTED")) {
      await prisma.dispatchJob.update({
        where: { id: job.id },
        data: { status: "FULFILLED" },
      });
      fulfilled += 1;
      continue;
    }
    const open = await listingStillOpen(job);
    if (!open) {
      await prisma.dispatchJob.update({
        where: { id: job.id },
        data: { status: "CANCELLED" },
      });
      cancelled += 1;
      continue;
    }
    const upcoming = nextWave(job.wave);
    if (!upcoming) {
      await prisma.dispatchJob.update({
        where: { id: job.id },
        data: { status: "EXPIRED" },
      });
      expiredJobs += 1;
      continue;
    }
    const started = new Date();
    await prisma.dispatchJob.update({
      where: { id: job.id },
      data: {
        wave: upcoming.wave,
        radiusKm: upcoming.radiusKm,
        waveStartedAt: started,
        waveExpiresAt: new Date(started.getTime() + upcoming.durationMs),
      },
    });
    await runWave(job.id);
    advanced += 1;
  }

  return {
    expiredOffers: expiredOffers.count,
    advanced,
    fulfilled,
    cancelled,
    expiredJobs,
    waves: DISPATCH_WAVE_PLAN.length,
  };
}

export { listingHref };
