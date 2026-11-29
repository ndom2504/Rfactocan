import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { isCourseMilestone } from "@/lib/trip-tracking";
import {
  endTripTracking,
  getTrackingSnapshot,
  pingTripTracking,
  recordTripMilestone,
  startTripTracking,
} from "@/lib/trip-tracking-service";

type Params = { params: Promise<{ id: string }> };

const bodySchema = z.object({
  action: z.enum(["start", "ping", "end", "milestone"]).default("ping"),
  milestone: z.enum(["AT_PICKUP", "BOARDED"]).optional(),
  latitude: z.number().gte(-90).lte(90).optional(),
  longitude: z.number().gte(-180).lte(180).optional(),
  accuracyM: z.number().positive().max(50000).optional().nullable(),
  heading: z.number().min(0).max(360).optional().nullable(),
  speedMps: z.number().min(0).max(80).optional().nullable(),
  recordedAt: z.string().datetime().optional().nullable(),
});

function fail(error: string | null | undefined) {
  if (error === "not_found") {
    return NextResponse.json({ error: "Trajet introuvable" }, { status: 404 });
  }
  if (error === "forbidden") {
    return NextResponse.json({ error: "Interdit" }, { status: 403 });
  }
  if (error === "cannot_start") {
    return NextResponse.json(
      {
        error:
          "Démarrez le suivi seulement après une réservation confirmée (et la remise du colis le cas échéant).",
      },
      { status: 400 }
    );
  }
  if (error === "already_started") {
    return NextResponse.json({ error: "Le suivi est déjà actif." }, { status: 409 });
  }
  if (error === "gps_required") {
    return NextResponse.json(
      {
        error:
          "Une position GPS valide est requise pour démarrer le suivi. Activez la localisation et réessayez.",
        code: "gps_required",
      },
      { status: 400 }
    );
  }
  if (error === "not_active") {
    return NextResponse.json(
      { error: "Aucun suivi GPS actif sur ce trajet." },
      { status: 400 }
    );
  }
  return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
}

export async function GET(request: Request, { params }: Params) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { id } = await params;
  const result = await getTrackingSnapshot(id, session);
  if (result.error || !("snapshot" in result) || !result.snapshot) {
    return fail(result.error);
  }
  return NextResponse.json(result.snapshot);
}

export async function POST(request: Request, { params }: Params) {
  const session = await getSessionUser(request);
  if (!session) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const body = parsed.data;
  if (body.action === "start") {
    const ping =
      body.latitude != null && body.longitude != null
        ? {
            latitude: body.latitude,
            longitude: body.longitude,
            accuracyM: body.accuracyM,
          }
        : undefined;
    const result = await startTripTracking(id, session, ping);
    if (result.error || !("snapshot" in result) || !result.snapshot) {
      return fail(result.error);
    }
    return NextResponse.json(result.snapshot);
  }
  if (body.action === "milestone") {
    const kind = body.milestone;
    if (!kind || !isCourseMilestone(kind)) {
      return NextResponse.json({ error: "Étape invalide" }, { status: 400 });
    }
    const result = await recordTripMilestone(id, session, kind);
    if (result.error || !("snapshot" in result) || !result.snapshot) {
      return fail(result.error);
    }
    return NextResponse.json(result.snapshot);
  }
  if (body.action === "end") {
    const result = await endTripTracking(id, session);
    if (result.error || !("snapshot" in result) || !result.snapshot) {
      return fail(result.error);
    }
    return NextResponse.json(result.snapshot);
  }
  if (body.latitude == null || body.longitude == null) {
    return NextResponse.json({ error: "Position GPS requise" }, { status: 400 });
  }
  const result = await pingTripTracking(id, session, {
    latitude: body.latitude,
    longitude: body.longitude,
    accuracyM: body.accuracyM,
    heading: body.heading,
    speedMps: body.speedMps,
    recordedAt: body.recordedAt,
  });
  if (result.error || !("snapshot" in result) || !result.snapshot) {
    return fail(result.error);
  }
  return NextResponse.json(result.snapshot);
}
