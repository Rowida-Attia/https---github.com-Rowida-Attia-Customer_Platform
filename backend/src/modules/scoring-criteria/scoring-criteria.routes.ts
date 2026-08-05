import { Router } from "express";
import { z } from "zod";
import { AuditAction, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { recalculateAllWeightedScores } from "../business-entities/business-entities.routes";

const router = Router();

router.use(authenticate);

// Kept in sync with WEIGHTABLE_METRIC_KEYS in business-entities.routes.ts —
// duplicated here as a fixed list so the admin UI/API can validate `key`
// without importing a private constant across modules.
const METRIC_KEYS = [
  "totalRevenue",
  "successfulOpportunityRate",
  "partnershipDurationMonths",
  "strategicAlignment",
  "customerBudgetSize",
] as const;

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const criteria = await prisma.scoringCriterion.findMany({ orderBy: { createdAt: "asc" } });
    const activeWeightTotal = criteria.filter((c) => c.isActive).reduce((sum, c) => sum + c.weight, 0);
    res.json({ criteria, activeWeightTotal, metricKeys: METRIC_KEYS });
  })
);

const createSchema = z.object({
  key: z.enum(METRIC_KEYS),
  label: z.string().min(1),
  weight: z.coerce.number().min(0).max(100),
  maxValue: z.coerce.number().gt(0),
  isActive: z.boolean().optional(),
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const criterion = await prisma.scoringCriterion.create({ data });
    await prisma.scoringCriterionAudit.create({
      data: {
        criterionId: criterion.id,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify(data),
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
  isActive: z.boolean().optional(),
});

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const existing = await prisma.scoringCriterion.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Scoring criterion not found");

    const criterion = await prisma.scoringCriterion.update({ where: { id: existing.id }, data });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of Object.keys(data) as (keyof typeof data)[]) {
      if (data[key] !== undefined && existing[key as keyof typeof existing] !== data[key]) {
        before[key] = existing[key as keyof typeof existing];
        after[key] = data[key];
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
    res.status(204).send();
  })
);

export default router;
