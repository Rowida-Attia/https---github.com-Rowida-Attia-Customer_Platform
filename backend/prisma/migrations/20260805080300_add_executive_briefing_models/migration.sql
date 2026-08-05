-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nameEn" TEXT NOT NULL,
    "nameAr" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "EntityProduct" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessEntityId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "notes" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EntityProduct_businessEntityId_fkey" FOREIGN KEY ("businessEntityId") REFERENCES "BusinessEntity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EntityProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RevenuePeriod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessEntityId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "amountSar" REAL NOT NULL,
    "isYtd" BOOLEAN NOT NULL DEFAULT false,
    "asOf" DATETIME,
    CONSTRAINT "RevenuePeriod_businessEntityId_fkey" FOREIGN KEY ("businessEntityId") REFERENCES "BusinessEntity" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EntityBrief" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "businessEntityId" TEXT NOT NULL,
    "verdictEn" TEXT,
    "verdictAr" TEXT,
    "achievementsEn" TEXT,
    "achievementsAr" TEXT,
    "challengesEn" TEXT,
    "challengesAr" TEXT,
    "growthEn" TEXT,
    "growthAr" TEXT,
    "experienceEn" TEXT,
    "experienceAr" TEXT,
    "cadenceEn" TEXT,
    "cadenceAr" TEXT,
    "nextStepEn" TEXT,
    "nextStepAr" TEXT,
    "healthOverride" TEXT,
    "healthOverrideReason" TEXT,
    "reviewedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    "updatedById" TEXT,
    CONSTRAINT "EntityBrief_businessEntityId_fkey" FOREIGN KEY ("businessEntityId") REFERENCES "BusinessEntity" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EntityBrief_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BusinessEntity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "data" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "totalRevenue" REAL,
    "successfulOpportunityRate" REAL,
    "partnershipDurationMonths" INTEGER,
    "strategicAlignment" REAL,
    "customerBudgetSize" REAL,
    "points" INTEGER,
    "classification" TEXT,
    "satisfactionScore" REAL,
    "logoUrl" TEXT,
    "accountOwnerId" TEXT,
    CONSTRAINT "BusinessEntity_accountOwnerId_fkey" FOREIGN KEY ("accountOwnerId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_BusinessEntity" ("classification", "createdAt", "customerBudgetSize", "data", "email", "id", "name", "partnershipDurationMonths", "phone", "points", "satisfactionScore", "strategicAlignment", "successfulOpportunityRate", "totalRevenue", "type", "updatedAt") SELECT "classification", "createdAt", "customerBudgetSize", "data", "email", "id", "name", "partnershipDurationMonths", "phone", "points", "satisfactionScore", "strategicAlignment", "successfulOpportunityRate", "totalRevenue", "type", "updatedAt" FROM "BusinessEntity";
DROP TABLE "BusinessEntity";
ALTER TABLE "new_BusinessEntity" RENAME TO "BusinessEntity";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "Product_code_key" ON "Product"("code");

-- CreateIndex
CREATE INDEX "EntityProduct_businessEntityId_idx" ON "EntityProduct"("businessEntityId");

-- CreateIndex
CREATE UNIQUE INDEX "EntityProduct_businessEntityId_productId_key" ON "EntityProduct"("businessEntityId", "productId");

-- CreateIndex
CREATE INDEX "RevenuePeriod_businessEntityId_idx" ON "RevenuePeriod"("businessEntityId");

-- CreateIndex
CREATE UNIQUE INDEX "RevenuePeriod_businessEntityId_year_isYtd_key" ON "RevenuePeriod"("businessEntityId", "year", "isYtd");

-- CreateIndex
CREATE UNIQUE INDEX "EntityBrief_businessEntityId_key" ON "EntityBrief"("businessEntityId");
