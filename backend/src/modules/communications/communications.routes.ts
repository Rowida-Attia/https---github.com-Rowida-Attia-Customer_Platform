import { Router } from "express";
import { z } from "zod";
import {
  BusinessEntityType,
  CommunicationStatus,
  CommunicationType,
  MeetingMessageTrigger,
  MeetingMode,
  MessageDepartment,
  MilestoneKind,
  Role,
  TaskActionType,
  TaskMeetingTiming,
  TaskType,
} from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import {
  cancelFollowUpIfRescheduled,
  ensureFollowUpForNewMeeting,
  reassignFollowUpToCoordinator,
  syncFollowUpOnMeetingStatus,
} from "../../utils/meetingFollowUp";
import { attachmentPath, attachmentUpload, deleteAttachmentFile } from "./attachment-storage";

const router = Router();

router.use(authenticate);

const communicationInclude = {
  participants: { select: { id: true, name: true, email: true, role: true } },
  coordinator: { select: { id: true, name: true, email: true, role: true } },
  businessEntity: { select: { id: true, name: true, type: true, email: true, phone: true } },
  entityAttendees: {
    select: { id: true, name: true, position: true, email: true, phone: true, businessEntityId: true },
  },
  attachments: {
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  },
  // Auto-created message tasks (before/after meeting, or the call/message task).
  tasks: {
    where: { actionType: TaskActionType.MESSAGE },
    select: {
      id: true,
      title: true,
      description: true,
      status: true,
      actionType: true,
      department: true,
      meetingTiming: true,
    },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const businessEntityId =
      typeof req.query.businessEntityId === "string" && req.query.businessEntityId.trim()
        ? req.query.businessEntityId.trim()
        : undefined;

    const communications = await prisma.communication.findMany({
      where: {
        isAdHoc: false,
        ...(businessEntityId ? { businessEntityId } : {}),
      },
      include: communicationInclude,
      orderBy: { scheduledAt: "asc" },
    });
    res.json(communications);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const communication = await prisma.communication.findUnique({
      where: { id: param(req, "id") },
      include: communicationInclude,
    });
    if (!communication) throw new HttpError(404, "Communication not found");
    res.json(communication);
  })
);

const createSchema = z.object({
  type: z.nativeEnum(CommunicationType),
  scheduledAt: z.coerce.date(),
  subject: z.string().trim().min(1).max(200),
  notes: z.string().optional().nullable(),
  businessEntityId: z.string().min(1),
  organization: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  contactEmail: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  businessPartnerType: z.nativeEnum(BusinessEntityType).optional().nullable(),
  meetingMode: z.nativeEnum(MeetingMode).optional().nullable(),
  meetingLink: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  durationMinutes: z.number().int().positive().max(24 * 60).optional().nullable(),
  participantIds: z.array(z.string().min(1)).min(1),
  entityAttendeeIds: z.array(z.string().min(1)).optional(),
  coordinatorId: z.string().min(1).optional().nullable(),
  // Optional writer copy/department. Message tasks are always created on schedule.
  beforeMessage: z.string().optional().nullable(),
  beforeMessageDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
  afterMessage: z.string().optional().nullable(),
  afterMessageDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
  messageSenderDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
  isAdHoc: z.boolean().optional(),
});

interface MeetingFields {
  meetingMode: MeetingMode | null;
  meetingLink: string | null;
  location: string | null;
}

const NO_MEETING_FIELDS: MeetingFields = { meetingMode: null, meetingLink: null, location: null };

/**
 * Resolves where a communication takes place. Only meetings have a mode, and each
 * mode keeps just its own detail field so switching modes leaves no stale value.
 * Absent fields fall back to `current`, which keeps partial updates partial.
 */
function resolveMeetingFields(
  type: CommunicationType,
  input: Partial<MeetingFields>,
  current: MeetingFields = NO_MEETING_FIELDS
): MeetingFields {
  if (type !== CommunicationType.MEETING) return NO_MEETING_FIELDS;

  const mode = input.meetingMode ?? current.meetingMode;
  if (!mode) return { meetingMode: null, meetingLink: null, location: null };

  if (mode === MeetingMode.ONLINE) {
    const meetingLink = (input.meetingLink ?? current.meetingLink)?.trim() || null;
    if (!meetingLink) throw new HttpError(400, "Online meetings need a meeting link");
    return { meetingMode: mode, meetingLink, location: null };
  }

  const location = (input.location ?? current.location)?.trim() || null;
  if (!location) throw new HttpError(400, "Offline meetings need a location");
  return { meetingMode: mode, meetingLink: null, location };
}

async function assertBusinessEntityExists(businessEntityId: string): Promise<void> {
  const entity = await prisma.businessEntity.findUnique({ where: { id: businessEntityId } });
  if (!entity) throw new HttpError(404, "Business entity not found");
}

/** The entity side can only be represented by attendees saved on that same entity. */
async function assertEntityAttendees(businessEntityId: string, attendeeIds: string[]): Promise<void> {
  if (attendeeIds.length === 0) return;
  const found = await prisma.businessEntityAttendee.count({
    where: { businessEntityId, id: { in: attendeeIds } },
  });
  if (found !== attendeeIds.length) {
    throw new HttpError(400, "Attendees must belong to the selected business entity");
  }
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}

function assertCoordinator(
  coordinatorId: string | null | undefined,
  participantIds: string[]
): string {
  if (!coordinatorId) throw new HttpError(400, "A coordinator is required");
  if (!participantIds.includes(coordinatorId)) {
    throw new HttpError(400, "The coordinator must be a participant");
  }
  return coordinatorId;
}

/** Duration is optional; follow-up tasks use it when present. */
function assertMeetingDuration(
  type: CommunicationType,
  durationMinutes: number | null | undefined
): number | null {
  if (type !== CommunicationType.MEETING) return null;
  return durationMinutes ?? null;
}

// --- Before/after message tasks ---------------------------------------------
// Optional one-off tasks entered on the schedule form: a message body plus which
// department sends it. Created directly as MEETING_ACTION tasks (bypassing the
// /tasks endpoint's own rules) and assigned to whoever scheduled the meeting,
// since the department itself has no user account to assign to.

const DEPARTMENT_LABELS: Record<MessageDepartment, string> = {
  [MessageDepartment.GOVERNMENT_PRODUCTS]: "Government Products",
  [MessageDepartment.INTEGRATED_SOLUTION]: "Integrated Solution",
  [MessageDepartment.MARKETING]: "Marketing",
  [MessageDepartment.CEO_OFFICE]: "CEO Office",
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildMessageTaskTitle(
  timing: TaskMeetingTiming | null,
  department: MessageDepartment | null | undefined,
  label?: string | null
): string {
  const when =
    timing === TaskMeetingTiming.BEFORE
      ? "before meeting"
      : timing === TaskMeetingTiming.AFTER
        ? "after meeting"
        : null;
  const dept = department ? DEPARTMENT_LABELS[department] : null;
  if (dept && when) return `Message – ${dept} (${when})`;
  if (dept) return `Message – ${dept}`;
  const entity = label?.trim();
  if (when && entity) return `Message (${when}) – ${entity}`;
  if (when) return `Message (${when})`;
  if (entity) return `Message – ${entity}`;
  return "Message";
}

function taskAssigneeId(
  communication: { coordinatorId: string | null },
  creatorId: string
): string {
  return communication.coordinatorId ?? creatorId;
}

/** A writer department may be chosen without a message body; a body still needs a writer. */
function assertMessagePairing(
  type: CommunicationType,
  label: "before" | "after",
  message: string | null | undefined,
  department: MessageDepartment | null | undefined
): void {
  if (type !== CommunicationType.MEETING) return;
  const hasMessage = !!message?.trim();
  const hasDepartment = !!department;
  if (hasMessage && !hasDepartment) {
    throw new HttpError(
      400,
      label === "before"
        ? "Select who will write the before-meeting message."
        : "Select who will write the after-meeting message."
    );
  }
}

interface DepartmentMessageInput {
  beforeMessage?: string | null;
  beforeMessageDepartment?: MessageDepartment | null;
  afterMessage?: string | null;
  afterMessageDepartment?: MessageDepartment | null;
}

async function createDepartmentMessageTasks(
  communication: {
    id: string;
    type: CommunicationType;
    scheduledAt: Date;
    businessEntityId: string | null;
    coordinatorId: string | null;
    organization: string | null;
    subject: string | null;
  },
  creatorId: string,
  input: DepartmentMessageInput
): Promise<void> {
  if (communication.type !== CommunicationType.MEETING) return;

  const assigneeId = taskAssigneeId(communication, creatorId);
  const label = communication.organization ?? communication.subject;
  const beforeDue = new Date(communication.scheduledAt.getTime() - DAY_MS);
  const afterDue = new Date(communication.scheduledAt.getTime() + DAY_MS);

  await Promise.all([
    prisma.task.create({
      data: {
        type: TaskType.MEETING_ACTION,
        actionType: TaskActionType.MESSAGE,
        meetingTiming: TaskMeetingTiming.BEFORE,
        department: input.beforeMessageDepartment ?? null,
        title: buildMessageTaskTitle(
          TaskMeetingTiming.BEFORE,
          input.beforeMessageDepartment,
          label
        ),
        description: input.beforeMessage?.trim() || null,
        dueDate: beforeDue,
        assigneeId,
        createdById: creatorId,
        businessEntityId: communication.businessEntityId,
        communicationId: communication.id,
      },
    }),
    prisma.task.create({
      data: {
        type: TaskType.MEETING_ACTION,
        actionType: TaskActionType.MESSAGE,
        meetingTiming: TaskMeetingTiming.AFTER,
        department: input.afterMessageDepartment ?? null,
        title: buildMessageTaskTitle(
          TaskMeetingTiming.AFTER,
          input.afterMessageDepartment,
          label
        ),
        description: input.afterMessage?.trim() || null,
        dueDate: afterDue,
        assigneeId,
        createdById: creatorId,
        businessEntityId: communication.businessEntityId,
        communicationId: communication.id,
      },
    }),
  ]);
}

async function upsertWriterTask(
  communication: {
    id: string;
    scheduledAt: Date;
    businessEntityId: string | null;
    coordinatorId: string | null;
    organization: string | null;
    subject: string | null;
    notes: string | null;
  },
  creatorId: string,
  department: MessageDepartment | null,
  meetingTiming: TaskMeetingTiming | null
): Promise<void> {
  const existing = await prisma.task.findFirst({
    where: {
      communicationId: communication.id,
      actionType: TaskActionType.MESSAGE,
      meetingTiming,
    },
    orderBy: { createdAt: "asc" },
  });
  const label = communication.organization ?? communication.subject;
  const title = buildMessageTaskTitle(meetingTiming, department, label);
  if (existing) {
    await prisma.task.update({
      where: { id: existing.id },
      data: { department, title },
    });
    return;
  }
  await prisma.task.create({
    data: {
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.MESSAGE,
      meetingTiming,
      department,
      title,
      description: meetingTiming ? null : communication.notes,
      dueDate:
        meetingTiming === TaskMeetingTiming.BEFORE
          ? new Date(communication.scheduledAt.getTime() - DAY_MS)
          : meetingTiming === TaskMeetingTiming.AFTER
            ? new Date(communication.scheduledAt.getTime() + DAY_MS)
            : communication.scheduledAt,
      assigneeId: taskAssigneeId(communication, creatorId),
      createdById: creatorId,
      businessEntityId: communication.businessEntityId,
      communicationId: communication.id,
    },
  });
}

/** One message task for a newly scheduled call or message. */
async function createMessageSenderTask(
  communication: {
    id: string;
    scheduledAt: Date;
    businessEntityId: string | null;
    coordinatorId: string | null;
    organization: string | null;
    subject: string | null;
    notes: string | null;
  },
  creatorId: string,
  department: MessageDepartment | null | undefined
): Promise<void> {
  const label = communication.organization ?? communication.subject;
  await prisma.task.create({
    data: {
      type: TaskType.MEETING_ACTION,
      actionType: TaskActionType.MESSAGE,
      department: department ?? null,
      title: buildMessageTaskTitle(null, department, label),
      description: communication.notes,
      dueDate: communication.scheduledAt,
      assigneeId: taskAssigneeId(communication, creatorId),
      createdById: creatorId,
      businessEntityId: communication.businessEntityId,
      communicationId: communication.id,
    },
  });
}

// --- Before/after meeting messages ------------------------------------------
// Auto-generated from the active MeetingMessageTemplate for each trigger.
// `visibleAt` is computed once at generation time — there's no background
// scheduler, the messages list endpoint just filters on `visibleAt <= now()`.

function renderTemplate(
  template: string,
  vars: { entityName: string; meetingDate: string; contactPerson: string }
): string {
  return template
    .replace(/\{\{\s*entityName\s*\}\}/g, vars.entityName)
    .replace(/\{\{\s*meetingDate\s*\}\}/g, vars.meetingDate)
    .replace(/\{\{\s*contactPerson\s*\}\}/g, vars.contactPerson);
}

async function generateBeforeMessage(communicationId: string): Promise<void> {
  const communication = await prisma.communication.findUnique({ where: { id: communicationId } });
  if (!communication || communication.type !== CommunicationType.MEETING) return;

  const template = await prisma.meetingMessageTemplate.findFirst({
    where: { trigger: MeetingMessageTrigger.BEFORE, isActive: true },
    orderBy: { createdAt: "asc" },
  });
  if (!template) return;

  const visibleAt = new Date(communication.scheduledAt.getTime() - template.offsetHours * 60 * 60 * 1000);
  const body = renderTemplate(template.bodyTemplate, {
    entityName: communication.organization ?? "the business entity",
    meetingDate: communication.scheduledAt.toLocaleString(),
    contactPerson: communication.contactPerson ?? "the contact",
  });

  await prisma.meetingMessage.create({
    data: {
      communicationId,
      trigger: MeetingMessageTrigger.BEFORE,
      templateId: template.id,
      body,
      visibleAt,
    },
  });
}

/** Rescheduling a still-upcoming meeting must not leave a stale BEFORE message behind. */
async function regenerateBeforeMessage(communicationId: string): Promise<void> {
  await prisma.meetingMessage.deleteMany({
    where: { communicationId, trigger: MeetingMessageTrigger.BEFORE, createdById: null },
  });
  await generateBeforeMessage(communicationId);
}

export async function generateAfterMessage(communicationId: string): Promise<void> {
  const communication = await prisma.communication.findUnique({ where: { id: communicationId } });
  if (!communication || communication.type !== CommunicationType.MEETING) return;

  // A meeting only gets one auto AFTER message, even if marked COMPLETED more than once.
  const alreadySent = await prisma.meetingMessage.findFirst({
    where: { communicationId, trigger: MeetingMessageTrigger.AFTER, createdById: null },
  });
  if (alreadySent) return;

  const template = await prisma.meetingMessageTemplate.findFirst({
    where: { trigger: MeetingMessageTrigger.AFTER, isActive: true },
    orderBy: { createdAt: "asc" },
  });
  if (!template) return;

  const body = renderTemplate(template.bodyTemplate, {
    entityName: communication.organization ?? "the business entity",
    meetingDate: communication.scheduledAt.toLocaleString(),
    contactPerson: communication.contactPerson ?? "the contact",
  });

  await prisma.meetingMessage.create({
    data: {
      communicationId,
      trigger: MeetingMessageTrigger.AFTER,
      templateId: template.id,
      body,
      visibleAt: new Date(),
    },
  });
}

router.post(
  "/",
  requireRole(Role.ADMIN, Role.CEO_OFFICE),
  asyncHandler(async (req, res) => {
    const {
      participantIds,
      entityAttendeeIds,
      coordinatorId,
      beforeMessage,
      beforeMessageDepartment,
      afterMessage,
      afterMessageDepartment,
      messageSenderDepartment,
      isAdHoc,
      ...rest
    } = createSchema.parse(req.body);
    // CEO Office can only create meetings, per its "Can create meetings" permission.
    if (req.user!.role === Role.CEO_OFFICE && rest.type !== CommunicationType.MEETING) {
      throw new HttpError(403, "CEO Office can only create meetings");
    }
    assertMessagePairing(rest.type, "before", beforeMessage, beforeMessageDepartment);
    assertMessagePairing(rest.type, "after", afterMessage, afterMessageDepartment);
    await assertBusinessEntityExists(rest.businessEntityId);
    const attendeeIds = unique(entityAttendeeIds ?? []);
    await assertEntityAttendees(rest.businessEntityId, attendeeIds);
    const meetingFields = resolveMeetingFields(rest.type, rest);
    const resolvedCoordinatorId = assertCoordinator(coordinatorId, participantIds);
    const durationMinutes = assertMeetingDuration(rest.type, rest.durationMinutes);
    const communication = await prisma.communication.create({
      data: {
        ...rest,
        ...meetingFields,
        isAdHoc:
          (rest.type === CommunicationType.CALL || rest.type === CommunicationType.MESSAGE) &&
          !!isAdHoc,
        coordinatorId: resolvedCoordinatorId,
        // Derived from start/end times on the client for any scheduled communication.
        durationMinutes,
        participants: { connect: participantIds.map((id) => ({ id })) },
        entityAttendees: { connect: attendeeIds.map((id) => ({ id })) },
      },
      include: communicationInclude,
    });
    await generateBeforeMessage(communication.id);
    await createDepartmentMessageTasks(communication, req.user!.id, {
      beforeMessage,
      beforeMessageDepartment,
      afterMessage,
      afterMessageDepartment,
    });
    if (
      communication.type === CommunicationType.MESSAGE ||
      communication.type === CommunicationType.CALL
    ) {
      await createMessageSenderTask(communication, req.user!.id, messageSenderDepartment);
    }
    try {
      await ensureFollowUpForNewMeeting(communication);
    } catch (err) {
      console.error("Failed to create meeting follow-up task", err);
    }
    // Writer tasks are created after the row, so reload before responding —
    // otherwise the view popup has no `tasks` and shows "No message writer".
    const created = await prisma.communication.findUnique({
      where: { id: communication.id },
      include: communicationInclude,
    });
    res.status(201).json(created ?? communication);
  })
);

const updateSchema = z.object({
  type: z.nativeEnum(CommunicationType).optional(),
  scheduledAt: z.coerce.date().optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  notes: z.string().optional().nullable(),
  businessEntityId: z.string().min(1).optional(),
  organization: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  contactEmail: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  businessPartnerType: z.nativeEnum(BusinessEntityType).optional().nullable(),
  meetingMode: z.nativeEnum(MeetingMode).optional().nullable(),
  meetingLink: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  durationMinutes: z.number().int().positive().max(24 * 60).optional().nullable(),
  participantIds: z.array(z.string().min(1)).optional(),
  entityAttendeeIds: z.array(z.string().min(1)).optional(),
  coordinatorId: z.string().min(1).optional().nullable(),
  beforeMessageDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
  afterMessageDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
  messageSenderDepartment: z.nativeEnum(MessageDepartment).optional().nullable(),
});

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const {
      participantIds,
      entityAttendeeIds,
      coordinatorId,
      beforeMessageDepartment,
      afterMessageDepartment,
      messageSenderDepartment,
      ...rest
    } = updateSchema.parse(req.body);
    if (rest.businessEntityId) await assertBusinessEntityExists(rest.businessEntityId);

    const existing = await prisma.communication.findUnique({
      where: { id: communicationId },
      select: {
        type: true,
        businessEntityId: true,
        meetingMode: true,
        meetingLink: true,
        location: true,
        status: true,
        scheduledAt: true,
        durationMinutes: true,
        coordinatorId: true,
        participants: { select: { id: true } },
      },
    });
    if (!existing) throw new HttpError(404, "Communication not found");

    if (entityAttendeeIds) {
      const entityId = rest.businessEntityId ?? existing.businessEntityId;
      if (!entityId && entityAttendeeIds.length > 0) {
        throw new HttpError(400, "Attendees must belong to the selected business entity");
      }
      if (entityId) await assertEntityAttendees(entityId, unique(entityAttendeeIds));
    }

    const nextType = rest.type ?? existing.type;
    const nextParticipantIds = participantIds ?? existing.participants.map((p) => p.id);
    const nextCoordinatorId = assertCoordinator(
      coordinatorId !== undefined ? coordinatorId : existing.coordinatorId,
      nextParticipantIds
    );
    const nextDurationMinutes = assertMeetingDuration(
      nextType,
      rest.durationMinutes !== undefined ? rest.durationMinutes : existing.durationMinutes
    );

    const communication = await prisma.communication
      .update({
        where: { id: communicationId },
        data: {
          ...rest,
          ...resolveMeetingFields(nextType, rest, existing),
          coordinatorId: nextCoordinatorId,
          durationMinutes: nextDurationMinutes,
          ...(participantIds ? { participants: { set: participantIds.map((id) => ({ id })) } } : {}),
          ...(entityAttendeeIds
            ? { entityAttendees: { set: unique(entityAttendeeIds).map((id) => ({ id })) } }
            : {}),
        },
        include: communicationInclude,
      })
      .catch(() => null);
    if (!communication) throw new HttpError(404, "Communication not found");

    if (
      nextCoordinatorId &&
      nextCoordinatorId !== existing.coordinatorId
    ) {
      await reassignFollowUpToCoordinator(communication.id, nextCoordinatorId);
    }

    // A still-upcoming meeting whose schedule moved must not keep showing a
    // BEFORE message timed against the old slot.
    const nowMeeting = communication.type === CommunicationType.MEETING;
    const scheduleChanged = rest.scheduledAt !== undefined || rest.durationMinutes !== undefined;
    if (nowMeeting && communication.status === CommunicationStatus.SCHEDULED && (scheduleChanged || rest.type)) {
      await regenerateBeforeMessage(communication.id);
      await cancelFollowUpIfRescheduled(
        communication.id,
        communication.scheduledAt,
        communication.durationMinutes,
        communication.status
      );
      try {
        await ensureFollowUpForNewMeeting(communication);
      } catch (err) {
        console.error("Failed to create meeting follow-up task", err);
      }
    }

    if (communication.type === CommunicationType.MEETING) {
      if (beforeMessageDepartment !== undefined) {
        await upsertWriterTask(
          communication,
          req.user!.id,
          beforeMessageDepartment,
          TaskMeetingTiming.BEFORE
        );
      }
      if (afterMessageDepartment !== undefined) {
        await upsertWriterTask(
          communication,
          req.user!.id,
          afterMessageDepartment,
          TaskMeetingTiming.AFTER
        );
      }
    }
    if (
      (communication.type === CommunicationType.CALL ||
        communication.type === CommunicationType.MESSAGE) &&
      messageSenderDepartment !== undefined
    ) {
      await upsertWriterTask(communication, req.user!.id, messageSenderDepartment, null);
    }

    const updated = await prisma.communication.findUnique({
      where: { id: communication.id },
      include: communicationInclude,
    });
    res.json(updated ?? communication);
  })
);

const statusSchema = z.object({ status: z.nativeEnum(CommunicationStatus) });

router.patch(
  "/:id/status",
  asyncHandler(async (req, res) => {
    const { status } = statusSchema.parse(req.body);
    const communicationId = param(req, "id");

    const communication = await prisma.communication.findUnique({
      where: { id: communicationId },
      include: communicationInclude,
    });
    if (!communication) throw new HttpError(404, "Communication not found");

    const isAdmin = req.user!.role === Role.ADMIN;
    const isParticipant = communication.participants.some((p) => p.id === req.user!.id);
    if (!isAdmin && !isParticipant) {
      throw new HttpError(
        403,
        "Only participants on this communication or an elm admin can change its status."
      );
    }

    const updated = await prisma.communication.update({
      where: { id: communicationId },
      data: { status },
      include: communicationInclude,
    });
    if (status === CommunicationStatus.COMPLETED) {
      await generateAfterMessage(communicationId);
    }
    await syncFollowUpOnMeetingStatus(communicationId, status);
    res.json(updated);
  })
);

const copySchema = z.object({
  scheduledAt: z.coerce.date(),
});

router.post(
  "/:id/copy",
  requireRole(Role.ADMIN, Role.CEO_OFFICE),
  asyncHandler(async (req, res) => {
    const sourceId = param(req, "id");
    const { scheduledAt } = copySchema.parse(req.body);

    const source = await prisma.communication.findUnique({
      where: { id: sourceId },
      include: {
        participants: { select: { id: true } },
        entityAttendees: { select: { id: true } },
      },
    });
    if (!source) throw new HttpError(404, "Communication not found");
    if (source.type !== CommunicationType.MEETING) {
      throw new HttpError(400, "Only meetings can be copied");
    }
    if (!source.businessEntityId) {
      throw new HttpError(400, "Source meeting has no business entity to copy");
    }
    const durationMinutes = assertMeetingDuration(source.type, source.durationMinutes);

    const communication = await prisma.communication.create({
      data: {
        type: source.type,
        scheduledAt,
        status: CommunicationStatus.SCHEDULED,
        notes: source.notes,
        subject: source.subject,
        organization: source.organization,
        contactPerson: source.contactPerson,
        position: source.position,
        contactEmail: source.contactEmail,
        contactPhone: source.contactPhone,
        businessPartnerType: source.businessPartnerType,
        meetingMode: source.meetingMode,
        meetingLink: source.meetingLink,
        location: source.location,
        durationMinutes,
        businessEntityId: source.businessEntityId,
        coordinatorId: source.coordinatorId,
        participants: { connect: source.participants.map((p) => ({ id: p.id })) },
        entityAttendees: { connect: source.entityAttendees.map((a) => ({ id: a.id })) },
      },
      include: communicationInclude,
    });
    await generateBeforeMessage(communication.id);
    try {
      await ensureFollowUpForNewMeeting(communication);
    } catch (err) {
      console.error("Failed to create meeting follow-up task", err);
    }
    res.status(201).json(communication);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.communication.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Communication not found");
    });
    res.status(204).send();
  })
);

// --- Attachments -----------------------------------------------------------
// Local disk storage for this pass (see attachment-storage.ts). Upload/delete
// are admin-only to match who can schedule and edit a communication; viewing
// and downloading is open to anyone who can already see the communication.

async function assertCommunicationExists(communicationId: string): Promise<void> {
  const exists = await prisma.communication.findUnique({ where: { id: communicationId }, select: { id: true } });
  if (!exists) throw new HttpError(404, "Communication not found");
}

router.get(
  "/:id/attachments",
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    await assertCommunicationExists(communicationId);
    const attachments = await prisma.communicationAttachment.findMany({
      where: { communicationId },
      select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
    res.json(attachments);
  })
);

router.post(
  "/:id/attachments",
  requireRole(Role.ADMIN, Role.CEO_OFFICE),
  (req, res, next) => {
    attachmentUpload(req, res, (err: unknown) => {
      if (err) return next(new HttpError(400, err instanceof Error ? err.message : "Upload failed"));
      next();
    });
  },
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    await assertCommunicationExists(communicationId);

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) throw new HttpError(400, "No files were uploaded");

    const created = await prisma.$transaction(
      files.map((file) =>
        prisma.communicationAttachment.create({
          data: {
            communicationId,
            fileName: file.originalname,
            storedName: file.filename,
            mimeType: file.mimetype,
            sizeBytes: file.size,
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
    const communicationId = param(req, "id");
    const attachment = await prisma.communicationAttachment.findFirst({
      where: { id: param(req, "attachmentId"), communicationId },
    });
    if (!attachment) throw new HttpError(404, "Attachment not found");

    // Inline so PDFs/images open in the browser viewer instead of forcing a download.
    const safeName = attachment.fileName.replace(/["\r\n]/g, "_");
    res.sendFile(attachmentPath(attachment.storedName), {
      headers: {
        "Content-Type": attachment.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeName}"`,
      },
    }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ message: "File is missing from storage" });
    });
  })
);

router.delete(
  "/:id/attachments/:attachmentId",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const attachment = await prisma.communicationAttachment.findFirst({
      where: { id: param(req, "attachmentId"), communicationId },
    });
    if (!attachment) throw new HttpError(404, "Attachment not found");

    await prisma.communicationAttachment.delete({ where: { id: attachment.id } });
    deleteAttachmentFile(attachment.storedName);

    res.status(204).send();
  })
);

// --- Meeting minutes --------------------------------------------------------
// One minute record per meeting. Write access matches who can change a
// communication's status (admin or a participant) — viewing is open to
// anyone who can already see the communication.

router.get(
  "/:id/minutes",
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    await assertCommunicationExists(communicationId);
    const minute = await prisma.meetingMinute.findUnique({
      where: { communicationId },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    res.json(minute);
  })
);

const minuteSchema = z.object({
  summary: z.string().min(1),
  decisions: z.string().optional().nullable(),
});

router.put(
  "/:id/minutes",
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const parsed = minuteSchema.parse(req.body);
    const communication = await prisma.communication.findUnique({
      where: { id: communicationId },
      include: { participants: { select: { id: true } } },
    });
    if (!communication) throw new HttpError(404, "Communication not found");
    if (communication.type !== CommunicationType.MEETING) {
      throw new HttpError(400, "Only meetings can have minutes");
    }

    const isAdmin = req.user!.role === Role.ADMIN;
    const isParticipant = communication.participants.some((p) => p.id === req.user!.id);
    if (!isAdmin && !isParticipant) {
      throw new HttpError(403, "Only participants on this meeting or an elm admin can add minutes.");
    }

    const minute = await prisma.meetingMinute.upsert({
      where: { communicationId },
      update: parsed,
      create: { ...parsed, communicationId, createdById: req.user!.id },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    res.json(minute);
  })
);

router.delete(
  "/:id/minutes",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    await prisma.meetingMinute.delete({ where: { communicationId } }).catch(() => {
      throw new HttpError(404, "No minutes recorded for this meeting");
    });
    res.status(204).send();
  })
);

// --- Meeting messages (before / after / milestone) --------------------------
// BEFORE/AFTER are auto-generated (see hooks near create/status-patch above);
// this section only exposes reading them and authoring MILESTONE ones.

router.get(
  "/:id/messages",
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    await assertCommunicationExists(communicationId);
    const messages = await prisma.meetingMessage.findMany({
      where: { communicationId },
      include: { createdBy: { select: { id: true, name: true } } },
      orderBy: { visibleAt: "asc" },
    });
    res.json(messages);
  })
);

const milestoneSchema = z.object({
  milestoneKind: z.nativeEnum(MilestoneKind),
  body: z.string().min(1),
});

router.post(
  "/:id/messages/milestone",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const parsed = milestoneSchema.parse(req.body);
    await assertCommunicationExists(communicationId);

    const message = await prisma.meetingMessage.create({
      data: {
        communicationId,
        trigger: MeetingMessageTrigger.MILESTONE,
        milestoneKind: parsed.milestoneKind,
        body: parsed.body,
        visibleAt: new Date(),
        createdById: req.user!.id,
      },
      include: { createdBy: { select: { id: true, name: true } } },
    });
    res.status(201).json(message);
  })
);

router.delete(
  "/:id/messages/:messageId",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const message = await prisma.meetingMessage.findFirst({
      where: { id: param(req, "messageId"), communicationId },
    });
    if (!message) throw new HttpError(404, "Message not found");
    await prisma.meetingMessage.delete({ where: { id: message.id } });
    res.status(204).send();
  })
);

export default router;
