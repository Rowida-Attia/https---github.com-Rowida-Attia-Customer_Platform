-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

CREATE TABLE "new_ScoringCriterion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "weight" REAL NOT NULL,
    "maxValue" REAL NOT NULL,
    "unit" TEXT,
    "description" TEXT,
    "highThreshold" REAL,
    "mediumThreshold" REAL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

INSERT INTO "new_ScoringCriterion" (
    "id", "key", "entityType", "label", "weight", "maxValue", "unit", "description",
    "highThreshold", "mediumThreshold", "isActive", "createdAt", "updatedAt"
)
SELECT
    "id", "key", 'CLIENT', "label", "weight", "maxValue", "unit", "description",
    "highThreshold", "mediumThreshold", "isActive", "createdAt", "updatedAt"
FROM "ScoringCriterion";

DROP TABLE "ScoringCriterion";
ALTER TABLE "new_ScoringCriterion" RENAME TO "ScoringCriterion";
CREATE UNIQUE INDEX "ScoringCriterion_key_entityType_key" ON "ScoringCriterion"("key", "entityType");
CREATE INDEX "ScoringCriterion_entityType_idx" ON "ScoringCriterion"("entityType");

INSERT INTO "ScoringCriterion" (
    "id", "key", "entityType", "label", "weight", "maxValue", "unit", "description",
    "highThreshold", "mediumThreshold", "isActive", "createdAt", "updatedAt"
) VALUES
    ('a1000000-0000-4000-8000-000000000001', 'totalRevenue', 'PARTNER', 'Financial Revenue', 35, 150, 'Million SAR', 'Total joint revenue from products and projects in the current fiscal year.', 150, 10, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a1000000-0000-4000-8000-000000000002', 'numberOfProductsInvolved', 'PARTNER', 'Number of Products Involved', 15, 8, 'Count', 'Number of Elm products involved in this partnership.', 8, 3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a1000000-0000-4000-8000-000000000003', 'strategicAlignment', 'PARTNER', 'Client Business Alignment with Strategy', 20, 8, '1–10', 'How closely the client''s business aligns with Elm strategy.', 8, 5, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a1000000-0000-4000-8000-000000000004', 'partnershipDurationMonths', 'PARTNER', 'Partnership Duration', 15, 120, 'Months', 'Months since the first official partnership agreement.', 120, 60, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a1000000-0000-4000-8000-000000000005', 'growthOpportunities', 'PARTNER', 'Growth Opportunities', 15, 8, 'Count', 'Potential expansion opportunities with this partner.', 8, 3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a2000000-0000-4000-8000-000000000001', 'totalRevenue', 'END_USER', 'Financial Revenue', 40, 150, 'Million SAR', 'Total joint revenue from products and projects in the current fiscal year.', 150, 10, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a2000000-0000-4000-8000-000000000002', 'annualRenewalRate', 'END_USER', 'Annual Renewal Rate', 25, 100, '%', 'Share of contracts or licenses renewed in the current year.', 80, 40, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a2000000-0000-4000-8000-000000000003', 'paymentCommitment', 'END_USER', 'Payment Commitment', 20, 100, '%', 'How reliably the end user meets payment commitments.', 80, 40, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
    ('a2000000-0000-4000-8000-000000000004', 'productPortfolio', 'END_USER', 'Product Portfolio', 15, 8, 'Count', 'Number of Elm products in the end user''s active portfolio.', 8, 3, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
