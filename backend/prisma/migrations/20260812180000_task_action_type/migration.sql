-- AlterTable
ALTER TABLE "Task" ADD COLUMN "actionType" TEXT;

-- Backfill existing meeting actions so the subtype is always set for that type.
UPDATE "Task" SET "actionType" = 'OTHER' WHERE "type" = 'MEETING_ACTION' AND "actionType" IS NULL;
