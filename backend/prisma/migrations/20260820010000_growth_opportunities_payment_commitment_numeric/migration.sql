-- Convert growthOpportunities and paymentCommitment from TEXT ratings to REAL numbers.
ALTER TABLE "BusinessEntity" ADD COLUMN "growthOpportunities_num" REAL;
ALTER TABLE "BusinessEntity" ADD COLUMN "paymentCommitment_num" REAL;

UPDATE "BusinessEntity"
SET "growthOpportunities_num" = CASE "growthOpportunities"
  WHEN 'High' THEN 100.0
  WHEN 'Medium' THEN 50.0
  WHEN 'Low' THEN 25.0
  ELSE NULL
END
WHERE "growthOpportunities" IS NOT NULL;

UPDATE "BusinessEntity"
SET "paymentCommitment_num" = CASE "paymentCommitment"
  WHEN 'High' THEN 100.0
  WHEN 'Medium' THEN 50.0
  WHEN 'Low' THEN 25.0
  ELSE NULL
END
WHERE "paymentCommitment" IS NOT NULL;

ALTER TABLE "BusinessEntity" DROP COLUMN "growthOpportunities";
ALTER TABLE "BusinessEntity" DROP COLUMN "paymentCommitment";
ALTER TABLE "BusinessEntity" RENAME COLUMN "growthOpportunities_num" TO "growthOpportunities";
ALTER TABLE "BusinessEntity" RENAME COLUMN "paymentCommitment_num" TO "paymentCommitment";
