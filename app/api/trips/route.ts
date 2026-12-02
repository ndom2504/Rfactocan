import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { openTripDateWhere } from "@/lib/listing-freshness";
import { startDispatchForTripBackground } from "@/lib/dispatch";
import { notifyCorridorForListingBackground } from "@/lib/listing-notify";
import { prisma } from "@/lib/prisma";
import {
  maxWeightForMode,
  normalizeTransportMode,
  normalizeTransportType,
  type TransportMode,
} from "@/lib/transport";

const emptyToUndefined = (value: unknown) => {
  if (value == null) return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;
  return value;
};

const schema = z
  .object({
    fromCountry: z.string().trim().min(2, "Pays de départ requis"),
    fromCity: z.string().trim().min(2, "Ville de départ requise"),
    toCountry: z.string().trim().min(2, "Pays d'arrivée requis"),
    toCity: z.string().trim().min(2, "Ville d'arrivée requise"),
    departAt: z
      .string()
      .min(1, "Date de départ requise")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Date de départ invalide"),
    arriveAt: z
      .string()
      .min(1, "Date d'arrivée requise")
      .refine((v) => !Number.isNaN(Date.parse(v)), "Date d'arrivée invalide"),
    weightKg: z.coerce
      .number({ error: "Poids invalide" })
      .positive("Poids invalide"),
    pricePerKgCad: z.coerce
      .number({ error: "Prix invalide" })
      .positive("Prix invalide")
      .max(100000, "Prix max 100 000 / kg"),
    currency: z.preprocess(
      emptyToUndefined,
      z.enum(["CAD", "USD", "EUR", "XOF", "XAF"]).optional()
    ),
    transportMode: z.preprocess(
      emptyToUndefined,
      z.enum(["AIR", "SEA", "RAIL", "ROAD"]).optional()
    ),
    transportType: z.preprocess(emptyToUndefined, z.string().optional()),
    acceptedGoods: z.string().trim().min(2, "Objets acceptés requis"),
    notes: z.preprocess(emptyToUndefined, z.string().optional()),
    airline: z.preprocess(emptyToUndefined, z.string().optional()),
    flightNumber: z.preprocess(emptyToUndefined, z.string().optional()),
    fromAirportCode: z.preprocess(emptyToUndefined, z.string().optional()),
    toAirportCode: z.preprocess(emptyToUndefined, z.string().optional()),
    priceNegotiable: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const mode = normalizeTransportMode(data.transportMode);
    const max = maxWeightForMode(mode);
    if (data.weightKg > max) {
      ctx.addIssue({
        code: "custom",
        message: `Poids max ${max} kg pour ce mode de transport`,
        path: ["weightKg"],
      });
    }
    const depart = Date.parse(data.departAt);
    const arrive = Date.parse(data.arriveAt);
    if (!Number.isNaN(depart) && !Number.isNaN(arrive) && arrive < depart) {
      ctx.addIssue({
        code: "custom",
        message: "La date d'arrivée doit être après le départ",
        path: ["arriveAt"],
      });
    }
  });

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mine = searchParams.get("mine") === "1";
  const space = searchParams.get("space") === "1";
  const toCountry = searchParams.get("toCountry") ?? undefined;
  const toCity = searchParams.get("toCity") ?? undefined;
  const modeParam = searchParams.get("transportMode");
  const transportMode = modeParam
    ? normalizeTransportMode(modeParam)
    : undefined;
  const session = await getSessionUser(request);

  if (mine && !session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const trips = await prisma.trip.findMany({
    where: {
      ...(mine && session
        ? {
            userId: session.id,
            ...(space ? {} : { status: "OPEN" as const }),
          }
        : { status: "OPEN" as const, AND: [openTripDateWhere()] }),
      ...(toCountry ? { toCountry } : {}),
      ...(toCity ? { toCity } : {}),
      ...(transportMode ? { transportMode } : {}),
    },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          ratingAvg: true,
          ratingCount: true,
          verifiedAt: true,
          avatarUrl: true,
        },
      },
      _count: {
        select: {
          bookings: {
            where: {
              status: space
                ? "PROPOSED"
                : { in: ["PROPOSED", "AWAITING_PAYMENT"] },
            },
          },
        },
      },
    },
    orderBy: { departAt: "asc" },
  });

  return NextResponse.json({
    trips: trips.map(({ _count, ...trip }) => ({
      ...trip,
      discussionCount: _count.bookings,
      pendingCount: _count.bookings,
    })),
  });
}

export async function POST(request: Request) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  try {
    const body = schema.parse(await request.json());
    const transportMode = normalizeTransportMode(
      body.transportMode
    ) as TransportMode;
    const transportType = normalizeTransportType(
      transportMode,
      body.transportType
    );
    const trip = await prisma.trip.create({
      data: {
        userId: session.id,
        fromCountry: body.fromCountry,
        fromCity: body.fromCity,
        toCountry: body.toCountry,
        toCity: body.toCity,
        departAt: new Date(body.departAt),
        arriveAt: new Date(body.arriveAt),
        weightKg: body.weightKg,
        pricePerKgCad: body.pricePerKgCad,
        currency: body.currency ?? "CAD",
        transportMode,
        transportType,
        acceptedGoods: body.acceptedGoods,
        notes: body.notes,
        airline: body.airline,
        flightNumber: body.flightNumber,
        fromAirportCode: body.fromAirportCode,
        toAirportCode: body.toAirportCode,
        priceNegotiable: body.priceNegotiable ?? true,
      },
    });
    notifyCorridorForListingBackground({
      excludeUserId: session.id,
      listingId: trip.id,
      kind: "trip",
      fromCountry: trip.fromCountry,
      fromCity: trip.fromCity,
      toCountry: trip.toCountry,
      toCity: trip.toCity,
      title: "Nouveau trajet sur votre corridor",
      body: `${trip.fromCity} → ${trip.toCity}`,
      href: `/trips/${trip.id}`,
    });
    startDispatchForTripBackground(trip);
    return NextResponse.json({ trip }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Données invalides" },
        { status: 400 }
      );
    }
    console.error(error);
    return NextResponse.json({ error: "Erreur serveur" }, { status: 500 });
  }
}
