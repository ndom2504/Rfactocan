CREATE TABLE IF NOT EXISTS "DispatchJob" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "listingType" TEXT NOT NULL,
  "listingId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "exclusive" BOOLEAN NOT NULL DEFAULT true,
  "wave" INTEGER NOT NULL DEFAULT 1,
  "radiusKm" INTEGER NOT NULL DEFAULT 15,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "waveStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "waveExpiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DispatchJob_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DispatchJob_listingType_listingId_kind_key" ON "DispatchJob"("listingType", "listingId", "kind");
CREATE INDEX IF NOT EXISTS "DispatchJob_status_waveExpiresAt_idx" ON "DispatchJob"("status", "waveExpiresAt");
CREATE INDEX IF NOT EXISTS "DispatchJob_status_wave_idx" ON "DispatchJob"("status", "wave");

CREATE TABLE IF NOT EXISTS "DispatchOffer" (
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "wave" INTEGER NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OFFERED',
  "bookingId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DispatchOffer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DispatchOffer_jobId_userId_key" ON "DispatchOffer"("jobId", "userId");
CREATE INDEX IF NOT EXISTS "DispatchOffer_userId_status_idx" ON "DispatchOffer"("userId", "status");
CREATE INDEX IF NOT EXISTS "DispatchOffer_status_expiresAt_idx" ON "DispatchOffer"("status", "expiresAt");
ALTER TABLE "DispatchOffer" DROP CONSTRAINT IF EXISTS "DispatchOffer_jobId_fkey";
ALTER TABLE "DispatchOffer" ADD CONSTRAINT "DispatchOffer_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "DispatchJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DispatchOffer" DROP CONSTRAINT IF EXISTS "DispatchOffer_userId_fkey";
ALTER TABLE "DispatchOffer" ADD CONSTRAINT "DispatchOffer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
