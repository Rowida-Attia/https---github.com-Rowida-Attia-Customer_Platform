import { Router } from "express";
import { z } from "zod";
import { AuditAction } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { requirePermission } from "../../utils/permissions";
import { recalculateAllClassifications } from "../business-entities/business-entities.routes";

const router = Router();

router.use(authenticate);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const tiers = await prisma.tier.findMany({ orderBy: { level: "asc" } });
    res.json(tiers);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const tier = await prisma.tier.findUnique({ where: { id: param(req, "id") } });
    if (!tier) throw new HttpError(404, "Tier not found");
    res.json(tier);
  })
);

const tierSchema = z.object({
  name: z.string().min(1),
  level: z.number().int(),
  description: z.string().optional().nullable(),
  minScore: z.number().int().min(0).max(100).optional().nullable(),
  maxScore: z.number().int().min(0).max(100).optional().nullable(),
  visibleToCeo: z.boolean().optional(),
});

router.post(
  "/",
  requirePermission("classificationSettings", "edit"),
  asyncHandler(async (req, res) => {
    const data = tierSchema.parse(req.body);
    const tier = await prisma.tier.create({ data });
    await prisma.tierAudit.create({
      data: {
        tierId: tier.id,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify(data),
        changedById: req.user!.id,
      },
    });
    res.status(201).json(tier);
  })
);

router.put(
  "/:id",
  requirePermission("classificationSettings", "edit"),
  asyncHandler(async (req, res) => {
    const parsed = tierSchema
      .partial()
      .extend({ skipRecalculation: z.boolean().optional() })
      .parse(req.body);
    const { skipRecalculation, ...data } = parsed;
    const existing = await prisma.tier.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Tier not found");

    const tier = await prisma.tier.update({ where: { id: existing.id }, data });

    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    for (const key of Object.keys(data) as (keyof typeof data)[]) {
      if (data[key] !== undefined && existing[key as keyof typeof existing] !== data[key]) {
        before[key] = existing[key as keyof typeof existing];
        after[key] = data[key];
      }
    }

    if (Object.keys(after).length > 0) {
      await prisma.tierAudit.create({
        data: {
          tierId: tier.id,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({ before, after }),
          changedById: req.user!.id,
        },
      });
    }

    // Batch threshold saves pass skipRecalculation on all but the last update
    // so entities are reclassified once against the final thresholds.
    if (!skipRecalculation && ("minScore" in data || "maxScore" in data)) {
      await recalculateAllClassifications(req.user!.id);
    }
    res.json(tier);
  })
);

router.delete(
  "/:id",
  requirePermission("classificationSettings", "edit"),
  asyncHandler(async (req, res) => {
    // Audits cascade with the tier row; snapshot who deleted it on the response path only.
    await prisma.tier.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Tier not found");
    });
    res.status(204).send();
  })
);

export default router;
