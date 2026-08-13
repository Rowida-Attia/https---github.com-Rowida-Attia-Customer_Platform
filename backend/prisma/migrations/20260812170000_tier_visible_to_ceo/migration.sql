-- AlterTable
ALTER TABLE "Tier" ADD COLUMN "visibleToCeo" BOOLEAN NOT NULL DEFAULT false;

-- Tier 1 is the CEO track by default
UPDATE "Tier" SET "visibleToCeo" = true WHERE "level" = 1;
