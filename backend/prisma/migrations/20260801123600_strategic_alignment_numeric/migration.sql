-- RedefineTables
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
    "classification" TEXT
);
INSERT INTO "new_BusinessEntity" (
    "id", "name", "type", "data", "email", "phone", "createdAt", "updatedAt",
    "totalRevenue", "successfulOpportunityRate", "partnershipDurationMonths",
    "strategicAlignment", "customerBudgetSize", "points", "classification"
)
SELECT
    "id", "name", "type", "data", "email", "phone", "createdAt", "updatedAt",
    "totalRevenue", "successfulOpportunityRate", "partnershipDurationMonths",
    CASE WHEN "strategicAlignment" GLOB '*[0-9]*' THEN CAST("strategicAlignment" AS REAL) ELSE NULL END,
    "customerBudgetSize", "points", "classification"
FROM "BusinessEntity";
DROP TABLE "BusinessEntity";
ALTER TABLE "new_BusinessEntity" RENAME TO "BusinessEntity";
PRAGMA foreign_keys=ON;
