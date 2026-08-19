-- AlterTable
ALTER TABLE "Communication" ADD COLUMN "coordinatorId" TEXT;

-- Backfill: first Elm participant on each meeting becomes the coordinator.
UPDATE "Communication"
SET "coordinatorId" = (
  SELECT "_CommunicationParticipants"."B"
  FROM "_CommunicationParticipants"
  WHERE "_CommunicationParticipants"."A" = "Communication"."id"
  LIMIT 1
)
WHERE "type" = 'MEETING';

-- CreateIndex
CREATE INDEX "Communication_coordinatorId_idx" ON "Communication"("coordinatorId");
