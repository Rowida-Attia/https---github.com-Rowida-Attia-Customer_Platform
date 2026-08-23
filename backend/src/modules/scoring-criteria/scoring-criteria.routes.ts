import { Router } from "express";
import { z } from "zod";
import { AuditAction, BusinessEntityType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { recalculateAllWeightedScores } from "../business-entities/business-entities.routes";
import {
  DEFAULT_CRITERIA,
  WEIGHTABLE_METRIC_KEYS,
  isWeightableMetricKey,
} from "./scoring-criteria.defaults";

const router = Router();

router.use(authenticate);

const METRIC_KEYS = WEIGHTABLE_METRIC_KEYS;

const SENSITIVITY_BAND = 5;

function assertThresholdOrder(
  high: number | null | undefined,
  medium: number | null | undefined
): void {
  if (high == null || medium == null) return;
  if (medium >= high) {
    throw new HttpError(400, "Medium threshold must be lower than High threshold.");
  }
}

function sensitiveCountFor(
  values: Array<number | null | undefined>,
  high: number | null | undefined,
  medium: number | null | undefined
): number {
  const bounds: number[] = [];
  if (high != null) bounds.push(high);
  if (medium != null) bounds.push(medium);
  if (bounds.length === 0) return 0;

  let count = 0;
  for (const raw of values) {
    if (raw == null) continue;
    if (bounds.some((b) => Math.abs(raw - b) <= SENSITIVITY_BAND)) count += 1;
  }
  return count;
}

async function buildListPayload() {
  const criteria = await prisma.scoringCriterion.findMany({
    orderBy: [{ entityType: "asc" }, { createdAt: "asc" }],
  });
  const activeWeightTotal = criteria.filter((c) => c.isActive).reduce((sum, c) => sum + c.weight, 0);

  const entities = await prisma.businessEntity.findMany({
    select: {
      type: true,
      totalRevenue: true,
      successfulOpportunityRate: true,
      partnershipDurationMonths: true,
      strategicAlignment: true,
      customerBudgetSize: true,
      numberOfProductsInvolved: true,
      growthOpportunities: true,
      annualRenewalRate: true,
      paymentCommitment: true,
      productPortfolio: true,
    },
  });

  const sensitiveCounts: Record<string, number> = {};
  for (const criterion of criteria) {
    if (!isWeightableMetricKey(criterion.key)) continue;
    const values = entities
      .filter((e) => e.type === criterion.entityType)
      .map((e) => e[criterion.key] as number | null | undefined);
    sensitiveCounts[criterion.id] = sensitiveCountFor(
      values,
      criterion.highThreshold,
      criterion.mediumThreshold
    );
  }

  return { criteria, activeWeightTotal, metricKeys: METRIC_KEYS, sensitiveCounts };
}

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json(await buildListPayload());
  })
);

const createSchema = z.object({
  key: z.enum(METRIC_KEYS),
  entityType: z.nativeEnum(BusinessEntityType),
  label: z.string().min(1),
  weight: z.coerce.number().min(0).max(100),
  maxValue: z.coerce.number().gt(0),
  unit: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  highThreshold: z.coerce.number().optional().nullable(),
  mediumThreshold: z.coerce.number().optional().nullable(),
  isActive: z.boolean().optional(),
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    assertThresholdOrder(data.highThreshold, data.mediumThreshold);

    const maxValue =
      data.highThreshold != null && data.highThreshold > 0 ? data.highThreshold : data.maxValue;

    const criterion = await prisma.scoringCriterion.create({
      data: { ...data, maxValue },
    });
    await prisma.scoringCriterionAudit.create({
      data: {
        criterionId: criterion.id,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify({ ...data, maxValue }),
        changedById: req.user!.id,
      },
    });
    await recalculateAllWeightedScores(req.user!.id);
    res.status(201).json(criterion);
  })
);

const updateSchema = z.object({
  label: z.string().min(1).optional(),
  weight: z.coerce.number().min(0).max(100).optional(),
  maxValue: z.coerce.number().gt(0).optional(),
  unit: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  highThreshold: z.coerce.number().optional().nullable(),
  mediumThreshold: z.coerce.number().optional().nullable(),
  isActive: z.boolean().optional(),
});

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const existing = await prisma.scoringCriterion.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Scoring criterion not found");

    const nextHigh = data.highThreshold !== undefined ? data.highThreshold : existing.highThreshold;
    const nextMedium =
      data.mediumThreshold !== undefined ? data.mediumThreshold : existing.mediumThreshold;
    assertThresholdOrder(nextHigh, nextMedium);

    if (data.weight !== undefined) {
      const siblings = await prisma.scoringCriterion.findMany({
        where: { entityType: existing.entityType, isActive: true, NOT: { id: existing.id } },
        select: { weight: true },
      });
      const typeCount = siblings.length + 1;
      const perCardMax = typeCount > 0 ? 100 / typeCount : 100;
      const others = siblings.reduce((sum, c) => sum + c.weight, 0);
      const increasing = data.weight > existing.weight;
      if (data.weight > perCardMax + 0.001) {
        throw new HttpError(400, "Each weight cannot exceed its equal share of 100%.");
      }
      if (increasing && others + data.weight > 100.001) {
        throw new HttpError(400, "Weights for this type cannot total more than 100%.");
      }
    }

    const writeData: typeof data & { maxValue?: number } = { ...data };
    if (data.highThreshold != null && data.highThreshold > 0) {
      writeData.maxValue = data.highThreshold;
    }

    const criterion = await prisma.scoringCriterion.update({
      where: { id: existing.id },
      data: writeData,
    });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of Object.keys(writeData) as (keyof typeof writeData)[]) {
      if (
        writeData[key] !== undefined &&
        existing[key as keyof typeof existing] !== writeData[key]
      ) {
        before[key] = existing[key as keyof typeof existing];
        after[key] = writeData[key];
      }
    }
    if (Object.keys(after).length > 0) {
      await prisma.scoringCriterionAudit.create({
        data: {
          criterionId: criterion.id,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({ before, after }),
          changedById: req.user!.id,
        },
      });
    }

    await recalculateAllWeightedScores(req.user!.id);
    res.json(criterion);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.scoringCriterion.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Scoring criterion not found");
    });
    await recalculateAllWeightedScores(req.user!.id);
    res.status(204).send();
  })
);

/** Restores the five default criteria (upsert by key) and returns the refreshed list payload shape. */
router.post(
  "/reset-defaults",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    for (const row of DEFAULT_CRITERIA) {
      await prisma.scoringCriterion.upsert({
        where: { key_entityType: { key: row.key, entityType: row.entityType } },
        update: {
          label: row.label,
          weight: row.weight,
          maxValue: row.maxValue,
          unit: row.unit,
          description: row.description,
          highThreshold: row.highThreshold,
          mediumThreshold: row.mediumThreshold,
          isActive: true,
        },
        create: row,
      });
    }
    await recalculateAllWeightedScores(req.user!.id);
    res.json(await buildListPayload());
  })
);

export default router;
