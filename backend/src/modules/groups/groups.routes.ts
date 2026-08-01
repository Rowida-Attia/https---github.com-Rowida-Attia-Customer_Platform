import { Router } from "express";
import { z } from "zod";
import { Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";

const router = Router();

router.use(authenticate);

const groupInclude = {
  members: { select: { id: true, name: true, email: true, role: true } },
  businessEntities: { select: { id: true, name: true, type: true } },
} as const;

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const groups = await prisma.group.findMany({
      include: groupInclude,
      orderBy: { name: "asc" },
    });
    res.json(groups);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const group = await prisma.group.findUnique({
      where: { id: param(req, "id") },
      include: groupInclude,
    });
    if (!group) throw new HttpError(404, "Group not found");
    res.json(group);
  })
);

const groupSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
});

const createGroupSchema = groupSchema.extend({
  memberIds: z.array(z.string().min(1)).optional(),
  businessEntityIds: z.array(z.string().min(1)).optional(),
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { memberIds, businessEntityIds, ...data } = createGroupSchema.parse(req.body);
    const group = await prisma.group.create({
      data: {
        ...data,
        ...(memberIds?.length ? { members: { connect: memberIds.map((id) => ({ id })) } } : {}),
        ...(businessEntityIds?.length
          ? { businessEntities: { connect: businessEntityIds.map((id) => ({ id })) } }
          : {}),
      },
      include: groupInclude,
    });
    res.status(201).json(group);
  })
);

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = groupSchema.partial().parse(req.body);
    const group = await prisma.group
      .update({ where: { id: param(req, "id") }, data, include: groupInclude })
      .catch(() => null);
    if (!group) throw new HttpError(404, "Group not found");
    res.json(group);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.group.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Group not found");
    });
    res.status(204).send();
  })
);

const memberSchema = z.object({ userId: z.string().min(1) });

router.post(
  "/:id/members",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { userId } = memberSchema.parse(req.body);
    const group = await prisma.group
      .update({
        where: { id: param(req, "id") },
        data: { members: { connect: { id: userId } } },
        include: groupInclude,
      })
      .catch(() => null);
    if (!group) throw new HttpError(404, "Group or user not found");
    res.json(group);
  })
);

router.delete(
  "/:id/members/:userId",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const group = await prisma.group
      .update({
        where: { id: param(req, "id") },
        data: { members: { disconnect: { id: param(req, "userId") } } },
        include: groupInclude,
      })
      .catch(() => null);
    if (!group) throw new HttpError(404, "Group or user not found");
    res.json(group);
  })
);

export default router;
