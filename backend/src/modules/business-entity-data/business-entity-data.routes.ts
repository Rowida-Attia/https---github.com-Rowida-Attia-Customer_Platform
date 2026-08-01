import { Router } from "express";
import { z } from "zod";
import { AuditAction, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";

const router = Router();

router.use(authenticate);

async function assertCanMaintainData(userId: string, isAdmin: boolean, businessEntityId: string) {
  if (isAdmin) return;

  const membership = await prisma.businessEntity.findFirst({
    where: {
      id: businessEntityId,
      groups: { some: { members: { some: { id: userId } } } },
    },
    select: { id: true },
  });

  if (!membership) {
    throw new HttpError(403, "You are not a member of a group assigned to this business entity");
  }
}

const dataSchema = z.object({ data: z.string() });

router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const { data } = dataSchema.parse(req.body);
    const isAdmin = req.user!.role === Role.ADMIN;

    const entityId = param(req, "id");
    const existing = await prisma.businessEntity.findUnique({ where: { id: entityId } });
    if (!existing) throw new HttpError(404, "Business entity not found");

    await assertCanMaintainData(req.user!.id, isAdmin, entityId);

    const entity = await prisma.businessEntity.update({
      where: { id: entityId },
      data: { data },
    });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({ data }),
        changedById: req.user!.id,
      },
    });

    res.json(entity);
  })
);

export default router;
