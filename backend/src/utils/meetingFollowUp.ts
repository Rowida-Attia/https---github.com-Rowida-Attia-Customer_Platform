import {
  CommunicationStatus,
  CommunicationType,
  Role,
  TaskStatus,
  TaskType,
} from "@prisma/client";
import { prisma } from "../lib/prisma";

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

export async function oldestCeoUser() {
  return prisma.user.findFirst({
    where: { role: Role.CEO },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
}

/** Cancel open Update Meeting Details tasks when a meeting is rescheduled into the future. */
export async function cancelFollowUpIfRescheduled(
  communicationId: string,
  scheduledAt: Date,
  durationMinutes: number | null | undefined,
  status: CommunicationStatus
): Promise<void> {
  if (status !== CommunicationStatus.SCHEDULED) return;
  if (isMeetingPastEnd(scheduledAt, durationMinutes)) return;

  await prisma.task.updateMany({
    where: {
      communicationId,
      type: TaskType.UPDATE_MEETING_DETAILS,
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    data: { status: TaskStatus.CANCELLED, completedAt: null },
  });
}

/** Close open Update Meeting Details tasks when the meeting is completed or cancelled. */
export async function syncFollowUpOnMeetingStatus(
  communicationId: string,
  status: CommunicationStatus
): Promise<void> {
  if (status === CommunicationStatus.COMPLETED) {
    await prisma.task.updateMany({
      where: {
        communicationId,
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      data: { status: TaskStatus.DONE, completedAt: new Date() },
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

/**
 * Ensure an open Update Meeting Details task exists for every overdue SCHEDULED meeting.
 * Returns the open follow-up tasks after ensuring.
 */
export async function ensureOverdueMeetingFollowUps() {
  const ceo = await oldestCeoUser();
  if (!ceo) {
    return prisma.task.findMany({
      where: {
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      include: inboxTaskInclude,
      orderBy: { createdAt: "desc" },
    });
  }

  const now = new Date();
  const scheduledMeetings = await prisma.communication.findMany({
    where: {
      type: CommunicationType.MEETING,
      status: CommunicationStatus.SCHEDULED,
      scheduledAt: { lt: now },
    },
    select: {
      id: true,
      scheduledAt: true,
      durationMinutes: true,
      businessEntityId: true,
    },
  });

  const overdue = scheduledMeetings.filter((m) =>
    isMeetingPastEnd(m.scheduledAt, m.durationMinutes, now)
  );
  if (overdue.length === 0) {
    return prisma.task.findMany({
      where: {
        type: TaskType.UPDATE_MEETING_DETAILS,
        status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
      },
      include: inboxTaskInclude,
      orderBy: { createdAt: "desc" },
    });
  }

  const existing = await prisma.task.findMany({
    where: {
      type: TaskType.UPDATE_MEETING_DETAILS,
      communicationId: { in: overdue.map((m) => m.id) },
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    },
    select: { communicationId: true },
  });
  const existingIds = new Set(existing.map((t) => t.communicationId).filter(Boolean));

  const toCreate = overdue.filter((m) => !existingIds.has(m.id));
  if (toCreate.length > 0) {
    await prisma.task.createMany({
      data: toCreate.map((m) => ({
        type: TaskType.UPDATE_MEETING_DETAILS,
        title: UPDATE_MEETING_DETAILS_TITLE,
        status: TaskStatus.OPEN,
        assigneeId: ceo.id,
        createdById: ceo.id,
        communicationId: m.id,
        businessEntityId: m.businessEntityId,
      })),
    });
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
 * CEO/admin manual start from New Task; assignee is always the oldest CEO.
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
      businessEntityId: true,
    },
  });
  if (!communication) {
    throw new Error("COMMUNICATION_NOT_FOUND");
  }
  if (communication.type !== CommunicationType.MEETING) {
    throw new Error("NOT_A_MEETING");
  }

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

  const ceo = await oldestCeoUser();
  if (!ceo) {
    throw new Error("NO_CEO");
  }

  return prisma.task.create({
    data: {
      type: TaskType.UPDATE_MEETING_DETAILS,
      title: UPDATE_MEETING_DETAILS_TITLE,
      status: TaskStatus.OPEN,
      assigneeId: ceo.id,
      createdById: params.createdById,
      communicationId: communication.id,
      businessEntityId: communication.businessEntityId,
      dueDate: params.dueDate ?? null,
    },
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
      businessEntity: { select: { id: true, name: true, type: true } },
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
