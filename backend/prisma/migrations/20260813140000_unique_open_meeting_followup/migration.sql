-- Keep a single open Update Meeting Details task per meeting.
-- Cancelled/done follow-ups can still be recreated if the meeting is later
-- SCHEDULED and ends again.
DELETE FROM "Task"
WHERE "id" IN (
  SELECT t."id"
  FROM "Task" t
  WHERE t."type" = 'UPDATE_MEETING_DETAILS'
    AND t."status" IN ('OPEN', 'IN_PROGRESS')
    AND t."communicationId" IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM "Task" older
      WHERE older."communicationId" = t."communicationId"
        AND older."type" = 'UPDATE_MEETING_DETAILS'
        AND older."status" IN ('OPEN', 'IN_PROGRESS')
        AND (
          older."createdAt" < t."createdAt"
          OR (older."createdAt" = t."createdAt" AND older."id" < t."id")
        )
    )
);

CREATE UNIQUE INDEX "Task_open_meeting_followup"
ON "Task"("communicationId")
WHERE "type" = 'UPDATE_MEETING_DETAILS'
  AND "status" IN ('OPEN', 'IN_PROGRESS')
  AND "communicationId" IS NOT NULL;
