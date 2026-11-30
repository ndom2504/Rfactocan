-- Unique story viewers + emoji reactions. Run once on Neon (additive).

CREATE TABLE IF NOT EXISTS "MemberStatusView" (
  "id" TEXT NOT NULL,
  "statusId" TEXT NOT NULL,
  "viewerId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberStatusView_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MemberStatusView_statusId_viewerId_key"
  ON "MemberStatusView" ("statusId", "viewerId");

CREATE INDEX IF NOT EXISTS "MemberStatusView_statusId_createdAt_idx"
  ON "MemberStatusView" ("statusId", "createdAt");

CREATE INDEX IF NOT EXISTS "MemberStatusView_viewerId_idx"
  ON "MemberStatusView" ("viewerId");

CREATE TABLE IF NOT EXISTS "MemberStatusReaction" (
  "id" TEXT NOT NULL,
  "statusId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "emoji" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MemberStatusReaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MemberStatusReaction_statusId_userId_key"
  ON "MemberStatusReaction" ("statusId", "userId");

CREATE INDEX IF NOT EXISTS "MemberStatusReaction_statusId_idx"
  ON "MemberStatusReaction" ("statusId");

CREATE INDEX IF NOT EXISTS "MemberStatusReaction_userId_idx"
  ON "MemberStatusReaction" ("userId");

DO $$ BEGIN
  ALTER TABLE "MemberStatusView"
    ADD CONSTRAINT "MemberStatusView_statusId_fkey"
    FOREIGN KEY ("statusId") REFERENCES "MemberStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberStatusView"
    ADD CONSTRAINT "MemberStatusView_viewerId_fkey"
    FOREIGN KEY ("viewerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberStatusReaction"
    ADD CONSTRAINT "MemberStatusReaction_statusId_fkey"
    FOREIGN KEY ("statusId") REFERENCES "MemberStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "MemberStatusReaction"
    ADD CONSTRAINT "MemberStatusReaction_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
