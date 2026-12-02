ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "courseAvailableUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "colisAvailableUntil" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "User_courseAvailableUntil_idx" ON "User"("courseAvailableUntil");
CREATE INDEX IF NOT EXISTS "User_colisAvailableUntil_idx" ON "User"("colisAvailableUntil");
