-- CreateTable
CREATE TABLE "BusinessEntityAttendee" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "position" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "businessEntityId" TEXT NOT NULL,
    CONSTRAINT "BusinessEntityAttendee_businessEntityId_fkey" FOREIGN KEY ("businessEntityId") REFERENCES "BusinessEntity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "BusinessEntityAttendee_businessEntityId_idx" ON "BusinessEntityAttendee"("businessEntityId");
