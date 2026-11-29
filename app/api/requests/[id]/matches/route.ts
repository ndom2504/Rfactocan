import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { openTripDateWhere } from "@/lib/listing-freshness";
import { prisma } from "@/lib/prisma";
import { rankMatches } from "@/lib/matching";
import { featureRetiredResponse } from "@/lib/feature-retired";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }

  const { id } = await params;
  const parcel = await prisma.parcelRequest.findUnique({ where: { id } });
  if (!parcel) {
    return NextResponse.json({ error: "Demande introuvable" }, { status: 404 });
  }
  if (parcel.userId !== session.id && session.role !== "ADMIN") {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }

  if (parcel.needType !== "PARCEL") {
    return featureRetiredResponse();
  }

  const trips = await prisma.trip.findMany({
    where: {
      status: "OPEN",
      userId: { not: parcel.userId },
      toCountry: parcel.toCountry,
      AND: [openTripDateWhere()],
    },
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          ratingAvg: true,
          ratingCount: true,
          verifiedAt: true,
          kycStatus: true,
          avatarUrl: true,
          completedDeliveries: true,
        },
      },
    },
  });

  const matches = rankMatches(trips, {
    toCountry: parcel.toCountry,
    toCity: parcel.toCity,
    fromCountry: parcel.fromCountry,
    fromCity: parcel.fromCity,
    weightKg: parcel.weightKg,
    desiredDate: parcel.desiredDate,
  }).map((m) => ({ kind: "trip" as const, ...m }));

  return NextResponse.json({ needType: "PARCEL", matches, matchKind: "trip" });
}
