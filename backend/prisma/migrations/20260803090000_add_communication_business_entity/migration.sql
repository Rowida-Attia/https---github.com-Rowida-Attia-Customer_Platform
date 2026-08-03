-- AlterTable
ALTER TABLE "Communication" ADD COLUMN "businessEntityId" TEXT REFERENCES "BusinessEntity" ("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "Communication_businessEntityId_idx" ON "Communication" ("businessEntityId");
