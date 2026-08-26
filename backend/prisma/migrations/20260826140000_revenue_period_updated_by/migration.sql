-- AlterTable
ALTER TABLE "RevenuePeriod" ADD COLUMN "updatedAt" DATETIME;
ALTER TABLE "RevenuePeriod" ADD COLUMN "updatedById" TEXT;

-- Backfill "when" from the existing YTD as-of stamp where we have one, else now.
UPDATE "RevenuePeriod" SET "updatedAt" = COALESCE("asOf", CURRENT_TIMESTAMP);
