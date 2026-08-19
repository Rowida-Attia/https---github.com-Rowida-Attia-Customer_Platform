import {
  CommunicationStatus,
  CommunicationType,
  Prisma,
  Role,
  TaskActionType,
  TaskStatus,
  TaskType,
} from "@prisma/client";
import { prisma } from "../lib/prisma";

function isUniqueConstraintError(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

export const UPDATE_MEETING_DETAILS_TITLE = "Update Meeting Details";

export function meetingEndAt(scheduledAt: Date, durationMinutes: number | null | undefined): Date {
  const minutes = durationMinutes ?? 0;
  return new Date(scheduledAt.getTime() + minutes * 60 * 1000);
}

export function isMeetingPastEnd(
  scheduledAt: Date,
  durationMinutes: number | null | undefined,
  now: Date = new Date()
): boolean {
  return meetingEndAt(scheduledAt, durationMinutes) < now;
}

export function minutesHaveContent(html: string | null | undefined): boolean {
  if (!html) return false;
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length > 0;
}

export type MeetingForFollowUp = {
  id: string;
  scheduledAt: Date;
  durationMinutes: number | null;
  coordinatorId: string | null;
  businessEntityId: string | null;
  status: CommunicationStatus;
};

/** True when the meeting has ended or been marked complete — the follow-up should exist. */
export function meetingQualifiesForFollowUp(
  meeting: Pick<MeetingForFollowUp, "scheduledAt" | "durationMinutes" | "status">,
  now: Date = new Date()
): boolean {
  if (meeting.status === CommunicationStatus.CANCELLED) return false;
  if (meeting.status === CommunicationStatus.COMPLETED) return true;
  return isMeetingPastEnd(meeting.scheduledAt, meeting.durationMinutes, now);
}

/**
 * Meetings that should have an Update Meeting Details task:
 * scheduled + past end, or completed — and not already covered by an existing follow-up.
 */
export function meetingsNeedingFollowUp(
  meetings: MeetingForFollowUp[],
  existingOpenIds: Set<string>,
  existingAnyIds: Set<string> = new Set(),
  now: Date = new Date()
): Array<MeetingForFollowUp & { coordinatorId: string }> {
  return meetings.filter((m): m is MeetingForFollowUp & { coordinatorId: string } => {
    if (!m.coordinatorId) return false;
    if (!meetingQualifiesForFollowUp(m, now)) return false;
    if (m.status === CommunicationStatus.COMPLETED) return !existingAnyIds.has(m.id);
    return !existingOpenIds.has(m.id);
  });
}

/** Keep the follow-up due date aligned with the meeting end when the schedule changes. */
export async function cancelFollowUpIfRescheduled(
  communicationId: string,
  scheduledAt: Date,
  durationMinutes: number | null | undefined,
  status: CommunicationStatus
): Promise<void> {
  if (status !== CommunicationStatus.SCHEDULED) return;

  await prisma.task.updateMany({
    where: {
      communicationId,
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    data: { dueDate: meetingEndAt(scheduledAt, durationMinutes) },
  });
}

/**
 * When a meeting is marked Complete, create Update Meeting Details if none exists
 * and leave any open follow-up open so it shows on Tasks.
 * Cancelled meetings close their open follow-up.
 */
export async function syncFollowUpOnMeetingStatus(
  communicationId: string,
  status: CommunicationStatus
): Promise<void> {
  if (status === CommunicationStatus.COMPLETED) {
    const existing = await prisma.task.findFirst({
      where: { communicationId, type: TaskType.UPDATE_MEETING_DETAILS },
      select: { id: true },
    });
    if (existing) return;

    const meeting = await prisma.communication.findUnique({
      where: { id: communicationId },
      select: { type: true, coordinatorId: true },
    });
    if (meeting?.type !== CommunicationType.MEETING || !meeting.coordinatorId) return;

    await getOrCreateMeetingFollowUp({
      communicationId,
      createdById: meeting.coordinatorId,
    });
    return;
  }

  if (status === CommunicationStatus.CANCELLED) {
    await prisma.task.updateMany({
      where: {
        communicationId,
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      data: { status: TaskStatus.CANCELLED, completedAt: null },
    });
  }
}

/** Reassign an open follow-up when the meeting coordinator changes. */
export async function reassignFollowUpToCoordinator(
  communicationId: string,
  coordinatorId: string
): Promise<void> {
  await prisma.task.updateMany({
    where: {
      communicationId,
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    data: { assigneeId: coordinatorId },
  });
}

/**
 * Ensure an Update Meeting Details task exists once a meeting has ended or
 * been marked complete. Upcoming scheduled meetings do not get a task yet.
 * Returns the open follow-up tasks after ensuring.
 */
export async function ensureOverdueMeetingFollowUps() {
  const now = new Date();
  const candidateMeetings = await prisma.communication.findMany({
    where: {
      type: CommunicationType.MEETING,
      status: { in: [CommunicationStatus.SCHEDULED, CommunicationStatus.COMPLETED] },
      coordinatorId: { not: null },
    },
    select: {
      id: true,
      scheduledAt: true,
      durationMinutes: true,
      businessEntityId: true,
      coordinatorId: true,
      status: true,
    },
  });

  const prematureFollowUps = await prisma.task.findMany({
    where: {
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      communication: { status: CommunicationStatus.SCHEDULED },
    },
    select: {
      id: true,
      communication: { select: { scheduledAt: true, durationMinutes: true, status: true } },
    },
  });
  const prematureIds = prematureFollowUps
    .filter((t) => t.communication && !meetingQualifiesForFollowUp(t.communication, now))
    .map((t) => t.id);
  if (prematureIds.length > 0) {
    await prisma.task.deleteMany({ where: { id: { in: prematureIds } } });
  }

  if (candidateMeetings.length === 0) {
    return prisma.task.findMany({
      where: {
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      include: inboxTaskInclude,
      orderBy: { createdAt: "desc" },
    });
  }

  const meetingIds = candidateMeetings.map((m) => m.id);
  const existing = await prisma.task.findMany({
    where: {
      type: TaskType.UPDATE_MEETING_DETAILS,
      communicationId: { in: meetingIds },
    },
    select: { communicationId: true, status: true },
  });
  const existingOpenIds = new Set(
    existing
      .filter((t) => t.status === TaskStatus.OPEN || t.status === TaskStatus.IN_PROGRESS)
      .map((t) => t.communicationId)
      .filter(Boolean) as string[]
  );
  const existingAnyIds = new Set(existing.map((t) => t.communicationId).filter(Boolean) as string[]);

  const toCreate = meetingsNeedingFollowUp(candidateMeetings, existingOpenIds, existingAnyIds, now);
  if (toCreate.length > 0) {
    try {
      await prisma.task.createMany({
        data: toCreate.map((m) => ({
          type: TaskType.UPDATE_MEETING_DETAILS,
          title: UPDATE_MEETING_DETAILS_TITLE,
          status: TaskStatus.OPEN,
          assigneeId: m.coordinatorId,
          createdById: m.coordinatorId,
          communicationId: m.id,
          businessEntityId: m.businessEntityId,
          dueDate: meetingEndAt(m.scheduledAt, m.durationMinutes),
        })),
      });
    } catch (err) {
      // Concurrent GET / interval can race the application-level duplicate check.
      // The partial unique index is the source of truth; skip and re-read.
      if (!isUniqueConstraintError(err)) throw err;
    }
  }

  return prisma.task.findMany({
    where: {
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    include: inboxTaskInclude,
    orderBy: { createdAt: "desc" },
  });
}

/**
 * Get or create an open Update Meeting Details task for a meeting.
 * Assignee is the meeting coordinator.
 */
export async function getOrCreateMeetingFollowUp(params: {
  communicationId: string;
  createdById: string;
  dueDate?: Date | null;
}) {
  const communication = await prisma.communication.findUnique({
    where: { id: params.communicationId },
    select: {
      id: true,
      type: true,
      scheduledAt: true,
      durationMinutes: true,
      businessEntityId: true,
      coordinatorId: true,
    },
  });
  if (!communication) {
    throw new Error("COMMUNICATION_NOT_FOUND");
  }
  if (communication.type !== CommunicationType.MEETING) {
    throw new Error("NOT_A_MEETING");
  }
  if (!communication.coordinatorId) {
    throw new Error("NO_COORDINATOR");
  }
  const dueDate =
    params.dueDate !== undefined
      ? params.dueDate
      : meetingEndAt(communication.scheduledAt, communication.durationMinutes);

  const existing = await prisma.task.findFirst({
    where: {
      communicationId: communication.id,
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    include: inboxTaskInclude,
  });
  if (existing) {
    if (params.dueDate !== undefined) {
      return prisma.task.update({
        where: { id: existing.id },
        data: { dueDate: params.dueDate },
        include: inboxTaskInclude,
      });
    }
    return existing;
  }

  try {
    return await prisma.task.create({
      data: {
        type: TaskType.UPDATE_MEETING_DETAILS,
        title: UPDATE_MEETING_DETAILS_TITLE,
        status: TaskStatus.OPEN,
        assigneeId: communication.coordinatorId,
        createdById: params.createdById,
        communicationId: communication.id,
        businessEntityId: communication.businessEntityId,
        dueDate,
      },
      include: inboxTaskInclude,
    });
  } catch (err) {
    if (!isUniqueConstraintError(err)) throw err;
    const raced = await prisma.task.findFirst({
      where: {
        communicationId: communication.id,
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      include: inboxTaskInclude,
    });
    if (raced) return raced;
    throw err;
  }
}

/** Create the coordinator follow-up when a meeting has already ended or is complete. */
export async function ensureFollowUpForNewMeeting(params: {
  id: string;
  type: CommunicationType;
  scheduledAt: Date;
  durationMinutes: number | null;
  coordinatorId: string | null;
  status?: CommunicationStatus;
}): Promise<void> {
  if (params.type !== CommunicationType.MEETING || !params.coordinatorId) return;
  if (
    !meetingQualifiesForFollowUp({
      scheduledAt: params.scheduledAt,
      durationMinutes: params.durationMinutes,
      status: params.status ?? CommunicationStatus.SCHEDULED,
    })
  ) {
    return;
  }
  await getOrCreateMeetingFollowUp({
    communicationId: params.id,
    createdById: params.coordinatorId,
    dueDate: meetingEndAt(params.scheduledAt, params.durationMinutes),
  });
}

export type FollowUpActionInput = {
  title: string;
  actionType: TaskActionType;
  description?: string | null;
  dueDate?: Date | null;
  assigneeId: string;
};

export type CompleteFollowUpInput = {
  taskId: string;
  actorId: string;
  actorRole: Role;
  status: CommunicationStatus;
  minutes: { summary: string; decisions?: string | null };
  actions: FollowUpActionInput[];
};

export async function completeMeetingFollowUp(params: CompleteFollowUpInput) {
  const task = await prisma.task.findUnique({
    where: { id: params.taskId },
    include: {
      communication: {
        include: { participants: { select: { id: true } } },
      },
    },
  });
  if (!task) throw new Error("TASK_NOT_FOUND");
  if (task.type !== TaskType.UPDATE_MEETING_DETAILS) throw new Error("NOT_A_FOLLOW_UP");

  const canManage =
    params.actorRole === Role.ADMIN ||
    params.actorRole === Role.CEO_OFFICE ||
    task.assigneeId === params.actorId;
  if (!canManage) throw new Error("FORBIDDEN");

  const communication = task.communication;
  if (!communication || communication.type !== CommunicationType.MEETING) {
    throw new Error("NOT_A_MEETING");
  }

  if (params.status === CommunicationStatus.COMPLETED && !minutesHaveContent(params.minutes.summary)) {
    throw new Error("MINUTES_REQUIRED");
  }

  const participantIds = new Set(communication.participants.map((p) => p.id));
  for (const action of params.actions) {
    if (!action.title.trim()) throw new Error("ACTION_TITLE_REQUIRED");
    if (params.actorRole !== Role.ADMIN && params.actorRole !== Role.CEO_OFFICE) {
      if (!participantIds.has(action.assigneeId)) throw new Error("ASSIGNEE_NOT_PARTICIPANT");
    }
  }

  const summary = params.minutes.summary.trim();
  const decisions = params.minutes.decisions?.trim() || null;
  const hasMinutes = minutesHaveContent(summary);

  await prisma.$transaction(async (tx) => {
    if (hasMinutes) {
      await tx.meetingMinute.upsert({
        where: { communicationId: communication.id },
        update: { summary, decisions },
        create: {
          communicationId: communication.id,
          summary,
          decisions,
          createdById: params.actorId,
        },
      });
    }

    for (const action of params.actions) {
      await tx.task.create({
        data: {
          type: TaskType.MEETING_ACTION,
          actionType: action.actionType,
          title: action.title.trim(),
          description: action.description?.trim() || null,
          dueDate: action.dueDate ?? null,
          assigneeId: action.assigneeId,
          createdById: params.actorId,
          communicationId: communication.id,
          businessEntityId: communication.businessEntityId,
          status: TaskStatus.OPEN,
        },
      });
    }

    await tx.communication.update({
      where: { id: communication.id },
      data: { status: params.status },
    });

    if (params.status === CommunicationStatus.COMPLETED) {
      await tx.task.update({
        where: { id: task.id },
        data: { status: TaskStatus.DONE, completedAt: new Date() },
      });
    } else if (params.status === CommunicationStatus.CANCELLED) {
      await tx.task.update({
        where: { id: task.id },
        data: { status: TaskStatus.CANCELLED, completedAt: null },
      });
    }
  });

  return prisma.task.findUniqueOrThrow({
    where: { id: task.id },
    include: inboxTaskInclude,
  });
}

export const inboxTaskInclude = {
  assignee: { select: { id: true, name: true, email: true } },
  createdBy: { select: { id: true, name: true } },
  businessEntity: { select: { id: true, name: true, type: true } },
  communication: {
    select: {
      id: true,
      type: true,
      scheduledAt: true,
      durationMinutes: true,
      status: true,
      organization: true,
      notes: true,
      meetingMode: true,
      meetingLink: true,
      location: true,
      businessEntityId: true,
      coordinatorId: true,
      businessEntity: { select: { id: true, name: true, type: true } },
      coordinator: { select: { id: true, name: true, email: true, role: true } },
      participants: { select: { id: true, name: true, email: true, role: true } },
      entityAttendees: {
        select: { id: true, name: true, position: true, email: true, phone: true, businessEntityId: true },
      },
      attachments: {
        select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
        orderBy: { createdAt: "asc" as const },
      },
      minute: {
        select: {
          id: true,
          summary: true,
          decisions: true,
          createdAt: true,
          updatedAt: true,
          createdBy: { select: { id: true, name: true } },
        },
      },
      tasks: {
        where: { type: TaskType.MEETING_ACTION },
        include: {
          assignee: { select: { id: true, name: true, email: true } },
          attachments: {
            select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
          },
        },
        orderBy: { createdAt: "desc" as const },
      },
    },
  },
} as const;
