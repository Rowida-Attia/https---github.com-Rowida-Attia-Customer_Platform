-- AlterTable
ALTER TABLE "Task" ADD COLUMN "isAdHoc" BOOLEAN NOT NULL DEFAULT false;

-- Existing ad-hoc rows were created as a calendar communication plus a linked task.
UPDATE "Task"
SET "isAdHoc" = 1
WHERE "communicationId" IN (
  SELECT "id" FROM "Communication" WHERE "isAdHoc" = 1
);
