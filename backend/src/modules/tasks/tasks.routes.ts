import { Router } from "express";
import { z } from "zod";
import { Prisma, Role, TaskStatus, TaskType } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";

const router = Router();

router.use(authenticate);

const taskInclude = {
  assignee: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true } },
  businessEntity: { select: { id: true, name: true, type: true } },
  communication: { select: { id: true, type: true, scheduledAt: true, organization: true } },
} as const;

async function memberEntityIds(userId: string): Promise<string[]> {
  const entities = await prisma.businessEntity.findMany({
    where: { groups: { some: { members: { some: { id: userId } } } } },
    select: { id: true },
  });
  return entities.map((e) => e.id);
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;

    const filters: Prisma.TaskWhereInput[] = [];
    if (typeof req.query.assigneeId === "string" && req.query.assigneeId) {
      filters.push({ assigneeId: req.query.assigneeId });
    }
    if (typeof req.query.businessEntityId === "string" && req.query.businessEntityId) {
      filters.push({ businessEntityId: req.query.businessEntityId });
    }
    if (typeof req.query.communicationId === "string" && req.query.communicationId) {
      filters.push({ communicationId: req.query.communicationId });
    }
    if (typeof req.query.type === "string" && req.query.type) {
      filters.push({ type: req.query.type as TaskType });
    }
    if (typeof req.query.status === "string" && req.query.status) {
      filters.push({ status: req.query.status as TaskStatus });
    }

    let scopeFilter: Prisma.TaskWhereInput | undefined;
    if (!isAdmin) {
      const entityIds = await memberEntityIds(user.id);
      scopeFilter = {
        OR: [
          { assigneeId: user.id },
          { createdById: user.id },
          ...(entityIds.length > 0 ? [{ businessEntityId: { in: entityIds } }] : []),
        ],
      };
    }

    const where: Prisma.TaskWhereInput = {
      AND: [...(scopeFilter ? [scopeFilter] : []), ...filters],
    };

    const tasks = await prisma.task.findMany({
      where,
      include: taskInclude,
      orderBy: [{ status: "asc" }, { dueDate: "asc" }, { createdAt: "desc" }],
    });
    res.json(tasks);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const task = await prisma.task.findUnique({ where: { id: param(req, "id") }, include: taskInclude });
    if (!task) throw new HttpError(404, "Task not found");
    res.json(task);
  })
);

const createSchema = z.object({
  type: z.nativeEnum(TaskType),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
  assigneeId: z.string().min(1),
  businessEntityId: z.string().min(1).optional().nullable(),
  communicationId: z.string().min(1).optional().nullable(),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createSchema.parse(req.body);
    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;

    if (parsed.type === TaskType.DATA_UPDATE) {
      if (!isAdmin) throw new HttpError(403, "Only an elm admin can assign a data-update task.");
    } else {
      // MEETING_ACTION: any participant of the referenced meeting/call can log an action item.
      if (!parsed.communicationId) {
        throw new HttpError(400, "Meeting action items must reference a communication");
      }
      const communication = await prisma.communication.findUnique({
        where: { id: parsed.communicationId },
        include: { participants: { select: { id: true } } },
      });
      if (!communication) throw new HttpError(404, "Communication not found");

      const isParticipant = communication.participants.some((p) => p.id === user.id);
      if (!isAdmin && !isParticipant) {
        throw new HttpError(403, "Only participants on this communication, or an elm admin, can log action items.");
      }
      const assigneeIsParticipant = communication.participants.some((p) => p.id === parsed.assigneeId);
      if (!assigneeIsParticipant) {
        throw new HttpError(400, "The assignee must be a participant on this communication.");
      }
    }

    if (parsed.businessEntityId) {
      const entity = await prisma.businessEntity.findUnique({ where: { id: parsed.businessEntityId } });
      if (!entity) throw new HttpError(404, "Business entity not found");
    }

    const task = await prisma.task.create({
      data: { ...parsed, createdById: user.id },
      include: taskInclude,
    });
    res.status(201).json(task);
  })
);

const updateSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
  assigneeId: z.string().min(1).optional(),
});

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const task = await prisma.task
      .update({ where: { id: param(req, "id") }, data, include: taskInclude })
      .catch(() => null);
    if (!task) throw new HttpError(404, "Task not found");
    res.json(task);
  })
);

const statusSchema = z.object({ status: z.nativeEnum(TaskStatus) });

router.patch(
  "/:id/status",
  asyncHandler(async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    const taskId = param(req, "id");
    const existing = await prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) throw new HttpError(404, "Task not found");

    const isAdmin = req.user!.role === Role.ADMIN;
    if (!isAdmin && existing.assigneeId !== req.user!.id) {
      throw new HttpError(403, "Only the assignee, or an elm admin, can update this task's status.");
    }

    const task = await prisma.task.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === TaskStatus.DONE ? new Date() : null,
      },
      include: taskInclude,
    });
    res.json(task);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.task.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Task not found");
    });
    res.status(204).send();
  })
);

export default router;
