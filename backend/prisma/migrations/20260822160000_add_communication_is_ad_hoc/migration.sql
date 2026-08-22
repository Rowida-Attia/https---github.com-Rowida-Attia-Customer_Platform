-- AlterTable
ALTER TABLE "Communication" ADD COLUMN "isAdHoc" BOOLEAN NOT NULL DEFAULT false;

-- Existing ad-hoc rows used the "Call – {customer}" / "Message – {customer}" subject.
UPDATE "Communication"
SET "isAdHoc" = 1
WHERE "type" IN ('CALL', 'MESSAGE')
  AND (
    "subject" LIKE 'Call – %'
    OR "subject" LIKE 'Message – %'
  );
