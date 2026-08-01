import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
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
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = tierSchema.parse(req.body);
    const tier = await prisma.tier.create({ data });
    res.status(201).json(tier);
  })
);

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = tierSchema.partial().parse(req.body);
    const tier = await prisma.tier.update({ where: { id: param(req, "id") }, data }).catch(() => null);
    if (!tier) throw new HttpError(404, "Tier not found");
    if ("minScore" in data || "maxScore" in data) {
      await recalculateAllClassifications();
    }
    res.json(tier);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.tier.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Tier not found");
    });
    res.status(204).send();
  })
);

export default router;
