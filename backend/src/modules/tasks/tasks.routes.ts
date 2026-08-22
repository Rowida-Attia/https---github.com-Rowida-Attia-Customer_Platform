import { Router } from "express";
import { z } from "zod";
import { Prisma, Role, TaskActionType, TaskMeetingTiming, TaskStatus, TaskType, CommunicationStatus, MessageDepartment } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { requirePermission } from "../../utils/permissions";
import {
  deleteTaskAttachmentFile,
  taskAttachmentPath,
  taskAttachmentUpload,
} from "./task-attachment-storage";
import { getOrCreateMeetingFollowUp, ensureOverdueMeetingFollowUps, completeMeetingFollowUp } from "../../utils/meetingFollowUp";
import { buildMessageTaskTitle, generateAfterMessage } from "../communications/communications.routes";

const router = Router();

router.use(authenticate);
// CEO has no Tasks access at all — block here as defense-in-depth even though
// the frontend also hides navigation into this module.
router.use(requirePermission("tasks", "view"));

const taskInclude = {
  assignee: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true } },
  businessEntity: { select: { id: true, name: true, type: true } },
  communication: {
    select: {
      id: true,
      type: true,
      scheduledAt: true,
      organization: true,
      status: true,
      durationMinutes: true,
      isAdHoc: true,
      businessEntityId: true,
      businessEntity: { select: { id: true, name: true, type: true } },
    },
  },
  attachments: {
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

async function memberEntityIds(userId: string): Promise<string[]> {
  const entities = await prisma.businessEntity.findMany({
    where: { groups: { some: { members: { some: { id: userId } } } } },
    select: { id: true },
  });
  return entities.map((e) => e.id);
}

function isAdminOrCeoOffice(role: Role): boolean {
  return role === Role.ADMIN || role === Role.CEO_OFFICE;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;
    const isCeoOffice = user.role === Role.CEO_OFFICE;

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

    await ensureOverdueMeetingFollowUps();

    let scopeFilter: Prisma.TaskWhereInput | undefined;
    if (!isAdmin) {
      if (isCeoOffice) {
        scopeFilter = {
          OR: [
            { assigneeId: user.id },
            { createdById: user.id },
            { type: TaskType.UPDATE_MEETING_DETAILS },
          ],
        };
      } else {
        const entityIds = await memberEntityIds(user.id);
        scopeFilter = {
          OR: [
            { assigneeId: user.id },
            { createdById: user.id },
            ...(entityIds.length > 0 ? [{ businessEntityId: { in: entityIds } }] : []),
          ],
        };
      }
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

const createMeetingFollowUpSchema = z.object({
  communicationId: z.string().min(1),
  dueDate: z.coerce.date().optional().nullable(),
});

/** CEO Office/admin: get-or-create Update Meeting Details for a meeting (opens workspace UI). */
router.post(
  "/meeting-follow-up",
  requireRole(Role.ADMIN, Role.CEO_OFFICE),
  asyncHandler(async (req, res) => {
    const parsed = createMeetingFollowUpSchema.parse(req.body);
    try {
      const task = await getOrCreateMeetingFollowUp({
        communicationId: parsed.communicationId,
        createdById: req.user!.id,
        dueDate: parsed.dueDate,
      });
      res.status(201).json(task);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "COMMUNICATION_NOT_FOUND") throw new HttpError(404, "Communication not found");
      if (code === "NOT_A_MEETING") {
        throw new HttpError(400, "Update Meeting Details can only be created for meetings.");
      }
      if (code === "NO_COORDINATOR") {
        throw new HttpError(400, "This meeting has no coordinator to assign Update Meeting Details.");
      }
      throw err;
    }
  })
);

const createSchema = z.object({
  type: z.nativeEnum(TaskType),
  actionType: z.nativeEnum(TaskActionType).optional().nullable(),
  meetingTiming: z.nativeEnum(TaskMeetingTiming).optional().nullable(),
  department: z.nativeEnum(MessageDepartment).optional().nullable(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  dueDate: z.coerce.date().optional().nullable(),
  assigneeId: z.string().min(1).optional(),
  businessEntityId: z.string().min(1).optional().nullable(),
  communicationId: z.string().min(1).optional().nullable(),
  isAdHoc: z.boolean().optional(),
});

router.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createSchema.parse(req.body);
    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;
    const isCeoOffice = user.role === Role.CEO_OFFICE;

    if (parsed.type === TaskType.UPDATE_MEETING_DETAILS) {
      throw new HttpError(
        400,
        "Update Meeting Details tasks are created via POST /tasks/meeting-follow-up or automatically by the system."
      );
    }

    if (parsed.isAdHoc && !parsed.assigneeId) {
      parsed.assigneeId = user.id;
    }

    if (parsed.meetingTiming) {
      if (!isAdmin && !isCeoOffice) {
        throw new HttpError(403, "Only CEO Office or an elm admin can create CEO tasks.");
      }
      if (parsed.type !== TaskType.MEETING_ACTION) {
        throw new HttpError(400, "Meeting timing can only be set on meeting action items.");
      }
      const ceoOffice = await prisma.user.findFirst({
        where: { role: Role.CEO_OFFICE },
        orderBy: { createdAt: "asc" },
      });
      if (!ceoOffice) throw new HttpError(400, "No CEO Office user exists to assign this task.");
      parsed.assigneeId = ceoOffice.id;
    } else if (!parsed.assigneeId) {
      throw new HttpError(400, "Assignee is required.");
    }

    if (parsed.isAdHoc) {
      if (parsed.type !== TaskType.MEETING_ACTION) {
        throw new HttpError(400, "Ad hoc communication must be a call or message task.");
      }
      if (parsed.actionType !== TaskActionType.CALL && parsed.actionType !== TaskActionType.MESSAGE) {
        throw new HttpError(400, "Ad hoc communication must be a call or message.");
      }
      if (!parsed.department) {
        throw new HttpError(400, "Select who will write the message.");
      }
      if (!parsed.businessEntityId) {
        throw new HttpError(400, "Ad hoc communication needs a business entity.");
      }
      parsed.communicationId = null;
      parsed.meetingTiming = null;
      parsed.assigneeId = parsed.assigneeId ?? user.id;
    } else if (parsed.type === TaskType.DATA_UPDATE) {
      parsed.actionType = null;
      parsed.meetingTiming = null;
    } else {
      // MEETING_ACTION
      if (!parsed.actionType) {
        throw new HttpError(400, "Meeting action items require an action type.");
      }
      if (!parsed.communicationId) {
        throw new HttpError(400, "Meeting action items must reference a communication");
      }
      const communication = await prisma.communication.findUnique({
        where: { id: parsed.communicationId },
        include: { participants: { select: { id: true } } },
      });
      if (!communication) throw new HttpError(404, "Communication not found");

      const isParticipant = communication.participants.some((p) => p.id === user.id);
      if (!isAdmin && !isCeoOffice && !isParticipant) {
        throw new HttpError(
          403,
          "Only participants on this communication, CEO Office, or an elm admin, can log action items."
        );
      }

      // CEO tasks are always assigned to CEO Office. Other actions must stay on attendees
      // unless an admin or CEO Office is creating them.
      if (!parsed.meetingTiming && !isCeoOffice && !isAdmin) {
        const assigneeIsParticipant = communication.participants.some((p) => p.id === parsed.assigneeId);
        if (!assigneeIsParticipant) {
          throw new HttpError(400, "The assignee must be a participant on this communication.");
        }
      }

      // Prefer the meeting's entity when the client omitted it.
      if (!parsed.businessEntityId && communication.businessEntityId) {
        parsed.businessEntityId = communication.businessEntityId;
      }
    }

    if (parsed.businessEntityId) {
      const entity = await prisma.businessEntity.findUnique({ where: { id: parsed.businessEntityId } });
      if (!entity) throw new HttpError(404, "Business entity not found");
    }

    const task = await prisma.task.create({
      data: {
        ...parsed,
        assigneeId: parsed.assigneeId!,
        createdById: user.id,
      },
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
  actionType: z.nativeEnum(TaskActionType).optional().nullable(),
  department: z.nativeEnum(MessageDepartment).optional().nullable(),
  businessEntityId: z.string().min(1).optional().nullable(),
});

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const data = updateSchema.parse(req.body);
    const existing = await prisma.task.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Task not found");

    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;
    if (!isAdmin) {
      const keys = Object.keys(data);
      const onlyDueDate = keys.length === 1 && keys[0] === "dueDate";
      const canEditFollowUpDue =
        existing.type === TaskType.UPDATE_MEETING_DETAILS &&
        (existing.status === TaskStatus.OPEN || existing.status === TaskStatus.IN_PROGRESS) &&
        (user.role === Role.CEO_OFFICE || existing.assigneeId === user.id);
      if (!canEditFollowUpDue || !onlyDueDate) {
        throw new HttpError(403, "Only an elm admin can edit this task.");
      }
    }

    if (existing.type !== TaskType.MEETING_ACTION) {
      delete data.actionType;
      delete data.department;
    } else if (data.actionType === null) {
      throw new HttpError(400, "Meeting action items require an action type.");
    }

    if (data.businessEntityId) {
      const entity = await prisma.businessEntity.findUnique({ where: { id: data.businessEntityId } });
      if (!entity) throw new HttpError(404, "Business entity not found");
    }

    const updateData: Prisma.TaskUncheckedUpdateInput = { ...data };
    if (
      existing.type === TaskType.MEETING_ACTION &&
      (existing.actionType === TaskActionType.MESSAGE || data.actionType === TaskActionType.MESSAGE) &&
      data.department !== undefined &&
      data.title === undefined
    ) {
      const communication = existing.communicationId
        ? await prisma.communication.findUnique({
            where: { id: existing.communicationId },
            select: { organization: true, subject: true },
          })
        : null;
      updateData.title = buildMessageTaskTitle(
        existing.meetingTiming,
        data.department,
        communication?.organization ?? communication?.subject
      );
    }

    const task = await prisma.task.update({
      where: { id: existing.id },
      data: updateData,
      include: taskInclude,
    });
    res.json(task);
  })
);

const statusSchema = z.object({
  status: z.nativeEnum(TaskStatus),
  resolutionDescription: z.string().optional().nullable(),
});

router.patch(
  "/:id/status",
  asyncHandler(async (req, res) => {
    const { status, resolutionDescription } = statusSchema.parse(req.body);
    const taskId = param(req, "id");
    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      include: { attachments: { select: { id: true } } },
    });
    if (!existing) throw new HttpError(404, "Task not found");

    const canManage =
      req.user!.role === Role.ADMIN ||
      req.user!.role === Role.CEO_OFFICE ||
      existing.assigneeId === req.user!.id;
    if (!canManage) {
      throw new HttpError(403, "Only the assignee, CEO Office, or an elm admin, can update this task's status.");
    }

    if (status === TaskStatus.DONE && existing.type === TaskType.MEETING_ACTION) {
      const resolution = (resolutionDescription ?? existing.resolutionDescription)?.trim();
      if (!resolution) {
        throw new HttpError(400, "Meeting action items require a resolution description when marked done.");
      }
      if (existing.attachments.length === 0) {
        throw new HttpError(400, "Meeting action items require proof of evidence before they can be marked done.");
      }
    }

    const task = await prisma.task.update({
      where: { id: taskId },
      data: {
        status,
        completedAt: status === TaskStatus.DONE ? new Date() : null,
        ...(resolutionDescription !== undefined
          ? { resolutionDescription: resolutionDescription?.trim() || null }
          : {}),
      },
      include: taskInclude,
    });
    res.json(task);
  })
);

router.post(
  "/:id/attachments",
  (req, res, next) => {
    taskAttachmentUpload(req, res, (err: unknown) => {
      if (err) return next(new HttpError(400, err instanceof Error ? err.message : "Upload failed"));
      next();
    });
  },
  asyncHandler(async (req, res) => {
    const taskId = param(req, "id");
    const existing = await prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) throw new HttpError(404, "Task not found");

    const canManage =
      req.user!.role === Role.ADMIN ||
      req.user!.role === Role.CEO_OFFICE ||
      existing.assigneeId === req.user!.id;
    if (!canManage) {
      throw new HttpError(403, "Only the assignee, CEO Office, or an elm admin, can upload proof for this task.");
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new HttpError(400, "No files were uploaded");

    const created = await prisma.$transaction(
      files.map((file) =>
        prisma.taskAttachment.create({
          data: {
            taskId,
            fileName: file.originalname,
            storedName: file.filename,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            uploadedById: req.user!.id,
          },
          select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
        })
      )
    );

    res.status(201).json(created);
  })
);

router.get(
  "/:id/attachments/:attachmentId/download",
  asyncHandler(async (req, res) => {
    const taskId = param(req, "id");
    const attachment = await prisma.taskAttachment.findFirst({
      where: { id: param(req, "attachmentId"), taskId },
    });
    if (!attachment) throw new HttpError(404, "Attachment not found");

    const safeName = attachment.fileName.replace(/["\r\n]/g, "_");
    res.sendFile(
      taskAttachmentPath(attachment.storedName),
      {
        headers: {
          "Content-Type": attachment.mimeType || "application/octet-stream",
          "Content-Disposition": `inline; filename="${safeName}"`,
        },
      },
      (err) => {
        if (err && !res.headersSent) res.status(404).json({ message: "File is missing from storage" });
      }
    );
  })
);

router.delete(
  "/:id/attachments/:attachmentId",
  asyncHandler(async (req, res) => {
    const taskId = param(req, "id");
    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) throw new HttpError(404, "Task not found");

    const canManage =
      isAdminOrCeoOffice(req.user!.role) || task.assigneeId === req.user!.id;
    if (!canManage) {
      throw new HttpError(403, "Only the assignee, CEO Office, or an elm admin, can delete proof for this task.");
    }

    const attachment = await prisma.taskAttachment.findFirst({
      where: { id: param(req, "attachmentId"), taskId },
    });
    if (!attachment) throw new HttpError(404, "Attachment not found");

    await prisma.taskAttachment.delete({ where: { id: attachment.id } });
    deleteTaskAttachmentFile(attachment.storedName);
    res.status(204).send();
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

const completeFollowUpSchema = z.object({
  status: z.nativeEnum(CommunicationStatus),
  minutes: z.object({
    summary: z.string(),
    decisions: z.string().optional().nullable(),
  }),
  actions: z
    .array(
      z.object({
        title: z.string().min(1),
        actionType: z.nativeEnum(TaskActionType),
        description: z.string().optional().nullable(),
        dueDate: z.coerce.date().optional().nullable(),
        assigneeId: z.string().min(1),
      })
    )
    .optional()
    .default([]),
});

router.post(
  "/:id/complete-meeting-follow-up",
  asyncHandler(async (req, res) => {
    const parsed = completeFollowUpSchema.parse(req.body);
    try {
      const task = await completeMeetingFollowUp({
        taskId: param(req, "id"),
        actorId: req.user!.id,
        actorRole: req.user!.role,
        status: parsed.status,
        minutes: parsed.minutes,
        actions: parsed.actions,
      });
      if (parsed.status === CommunicationStatus.COMPLETED && task.communicationId) {
        await generateAfterMessage(task.communicationId);
      }
      res.json(task);
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      if (code === "TASK_NOT_FOUND") throw new HttpError(404, "Task not found");
      if (code === "NOT_A_FOLLOW_UP") {
        throw new HttpError(400, "Only Update Meeting Details tasks can save meeting wrap-up.");
      }
      if (code === "FORBIDDEN") {
        throw new HttpError(403, "Only the assignee, CEO Office, or an elm admin, can save this wrap-up.");
      }
      if (code === "NOT_A_MEETING") throw new HttpError(400, "This task is not linked to a meeting.");
      if (code === "MINUTES_REQUIRED") {
        throw new HttpError(400, "Meeting minutes are required before marking the meeting completed.");
      }
      if (code === "ACTION_TITLE_REQUIRED") throw new HttpError(400, "Each follow-up action needs a title.");
      if (code === "ASSIGNEE_NOT_PARTICIPANT") {
        throw new HttpError(400, "The assignee must be a participant on this communication.");
      }
      throw err;
    }
  })
);

export default router;
