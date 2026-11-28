import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  googleMapsDirUrl,
  navigateCopy,
  navigatePhase,
  parseOrigin,
  pickRouteStops,
  cityFallbackStop,
} from "@/lib/booking-navigate";
import { fetchDrivingRoute, geocodePlace } from "@/lib/mapbox-driving";
import { isSeatBooking } from "@/lib/booking-lane";
import { prisma } from "@/lib/prisma";
import type { RouteStop } from "@/lib/route-geo";
import { mapsPreviewPath } from "@/lib/route-geo";

type Params = { params: Promise<{ id: string }> };

async function resolveStop(
  encoded: RouteStop | null,
  city: string,
  country: string
): Promise<RouteStop | null> {
  if (encoded && Number.isFinite(encoded.lng) && Number.isFinite(encoded.lat)) {
    return encoded;
  }
  const fallback = cityFallbackStop(city, country);
  return geocodePlace(fallback.query, fallback.country);
}

export async function GET(request: Request, { params }: Params) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { id } = await params;
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      request: {
        select: {
          description: true,
          fromCity: true,
          fromCountry: true,
          toCity: true,
          toCountry: true,
        },
      },
      trip: {
        select: {
          userId: true,
          notes: true,
          fromCity: true,
          fromCountry: true,
          toCity: true,
          toCountry: true,
        },
      },
    },
  });
  if (!booking) {
    return NextResponse.json({ error: "Réservation introuvable" }, { status: 404 });
  }
  const isTraveler = booking.trip.userId === session.id;
  const isSender = booking.senderId === session.id;
  if (!isTraveler && !isSender && session.role !== "ADMIN") {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }

  const phase = navigatePhase(booking.status);
  if (!phase) {
    return NextResponse.json({
      phase: null,
      status: booking.status,
      instruction: null,
    });
  }

  const { searchParams } = new URL(request.url);
  const origin = parseOrigin(
    searchParams.get("fromLng"),
    searchParams.get("fromLat")
  );
  const locale = searchParams.get("lang") === "en" ? "en" : "fr";

  const fromCity = booking.request?.fromCity ?? booking.trip.fromCity;
  const toCity = booking.request?.toCity ?? booking.trip.toCity;
  const fromCountry = booking.request?.fromCountry ?? booking.trip.fromCountry;
  const toCountry = booking.request?.toCountry ?? booking.trip.toCountry;

  const picked = pickRouteStops({
    requestNotes: booking.request?.description,
    tripNotes: booking.trip.notes,
    fromCity,
    fromCountry,
    toCity,
    toCountry,
  });

  const pickup = await resolveStop(picked.pickup, fromCity, fromCountry);
  const dropoff = await resolveStop(picked.dropoff, toCity, toCountry);
  const destination = phase === "pickup" ? pickup : dropoff;
  if (!destination) {
    return NextResponse.json(
      { error: "Adresse de destination introuvable" },
      { status: 422 }
    );
  }

  let distanceKm: number | null = null;
  let durationMin: number | null = null;
  let coordinates: [number, number][] = [];
  if (origin) {
    const driving = await fetchDrivingRoute(origin, destination);
    if (driving) {
      distanceKm = driving.distanceKm;
      durationMin = driving.durationMin;
      coordinates = driving.coordinates;
    }
  }

  const copy = navigateCopy({
    phase,
    status: booking.status,
    destination: destination.address || destination.city,
    isSeat: isSeatBooking(booking),
    locale,
  });

  const originStop = origin
    ? {
        address: "Position actuelle",
        city: "",
        country: destination.country,
        lng: origin.lng,
        lat: origin.lat,
      }
    : null;

  return NextResponse.json({
    phase,
    status: booking.status,
    role: isTraveler ? "traveler" : isSender ? "sender" : "admin",
    instruction: copy.instruction,
    hint: copy.hint,
    confirmLabel: copy.confirmLabel,
    confirmStatus: copy.confirmStatus,
    destination,
    pickup,
    dropoff,
    origin: originStop,
    distanceKm,
    durationMin,
    coordinates,
    mapsUrl: googleMapsDirUrl({ dest: destination, origin }),
    previewUrl:
      originStop != null
        ? mapsPreviewPath({ from: originStop, to: destination })
        : pickup && dropoff
          ? mapsPreviewPath({ from: pickup, to: dropoff })
          : null,
    needLocation: !origin && isTraveler,
  });
}
