-- Additive live GPS tracking (Course + Colis). Safe to run on Neon.

DO $$ BEGIN
  CREATE TYPE "TripTrackingStatus" AS ENUM (
    'IDLE',
    'AWAITING_DEPARTURE',
    'EN_ROUTE',
    'DELAYED',
    'ARRIVING',
    'COMPLETED',
    'STALE'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "TripTracking" (
  "id" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "status" "TripTrackingStatus" NOT NULL DEFAULT 'AWAITING_DEPARTURE',
  "startedAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),
  "plannedDepartAt" TIMESTAMP(3) NOT NULL,
  "plannedArriveAt" TIMESTAMP(3),
  "etaAt" TIMESTAMP(3),
  "remainingKm" DOUBLE PRECISION,
  "remainingMin" INTEGER,
  "lastLat" DOUBLE PRECISION,
  "lastLng" DOUBLE PRECISION,
  "lastAccuracyM" DOUBLE PRECISION,
  "lastHeading" DOUBLE PRECISION,
  "lastSpeedMps" DOUBLE PRECISION,
  "lastFixAt" TIMESTAMP(3),
  "routeGeometryJson" TEXT NOT NULL DEFAULT '[]',
  "delayMin" INTEGER NOT NULL DEFAULT 0,
  "offRouteM" DOUBLE PRECISION,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TripTracking_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TripTracking_tripId_key" ON "TripTracking"("tripId");
CREATE INDEX IF NOT EXISTS "TripTracking_status_lastFixAt_idx" ON "TripTracking"("status", "lastFixAt");

CREATE TABLE IF NOT EXISTS "TripTrackingPing" (
  "id" TEXT NOT NULL,
  "trackingId" TEXT NOT NULL,
  "latitude" DOUBLE PRECISION NOT NULL,
  "longitude" DOUBLE PRECISION NOT NULL,
  "accuracyM" DOUBLE PRECISION,
  "heading" DOUBLE PRECISION,
  "speedMps" DOUBLE PRECISION,
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TripTrackingPing_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TripTrackingPing_trackingId_recordedAt_idx"
  ON "TripTrackingPing"("trackingId", "recordedAt");

CREATE TABLE IF NOT EXISTS "TripTrackingEvent" (
  "id" TEXT NOT NULL,
  "trackingId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "eventKey" TEXT NOT NULL,
  "metaJson" TEXT NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TripTrackingEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TripTrackingEvent_eventKey_key" ON "TripTrackingEvent"("eventKey");
CREATE INDEX IF NOT EXISTS "TripTrackingEvent_trackingId_createdAt_idx"
  ON "TripTrackingEvent"("trackingId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "TripTracking"
    ADD CONSTRAINT "TripTracking_tripId_fkey"
    FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TripTrackingPing"
    ADD CONSTRAINT "TripTrackingPing_trackingId_fkey"
    FOREIGN KEY ("trackingId") REFERENCES "TripTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "TripTrackingEvent"
    ADD CONSTRAINT "TripTrackingEvent_trackingId_fkey"
    FOREIGN KEY ("trackingId") REFERENCES "TripTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
