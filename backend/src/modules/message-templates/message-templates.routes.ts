import { Router } from "express";
import { z } from "zod";
import { MeetingMessageTrigger, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";

const router = Router();

router.use(authenticate);

// BEFORE/AFTER only — MILESTONE messages are authored directly, no template.
const templateTriggerSchema = z.enum(["BEFORE", "AFTER"]);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const templates = await prisma.meetingMessageTemplate.findMany({ orderBy: { createdAt: "asc" } });
    res.json(templates);
  })
);

const createSchema = z.object({
  trigger: templateTriggerSchema,
  name: z.string().min(1),
  bodyTemplate: z.string().min(1),
  offsetHours: z.coerce.number().int().min(0).max(24 * 30).optional(),
  isActive: z.boolean().optional(),
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const template = await prisma.meetingMessageTemplate.create({
      data: { ...data, trigger: data.trigger as MeetingMessageTrigger },
    });
    res.status(201).json(template);
  })
);

const updateSchema = createSchema.partial();

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const template = await prisma.meetingMessageTemplate
      .update({
        where: { id: param(req, "id") },
        data: { ...data, trigger: data.trigger as MeetingMessageTrigger | undefined },
      })
      .catch(() => null);
    if (!template) throw new HttpError(404, "Message template not found");
    res.json(template);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.meetingMessageTemplate.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Message template not found");
    });
    res.status(204).send();
  })
);

export default router;
