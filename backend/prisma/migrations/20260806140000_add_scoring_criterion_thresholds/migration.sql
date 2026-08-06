-- AlterTable
ALTER TABLE "ScoringCriterion" ADD COLUMN "unit" TEXT;
ALTER TABLE "ScoringCriterion" ADD COLUMN "description" TEXT;
ALTER TABLE "ScoringCriterion" ADD COLUMN "highThreshold" DOUBLE PRECISION;
ALTER TABLE "ScoringCriterion" ADD COLUMN "mediumThreshold" DOUBLE PRECISION;
