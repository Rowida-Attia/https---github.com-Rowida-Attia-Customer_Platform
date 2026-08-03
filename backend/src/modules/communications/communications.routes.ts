import { Router } from "express";
import { z } from "zod";
import { BusinessEntityType, CommunicationStatus, CommunicationType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";

const router = Router();

router.use(authenticate);

const communicationInclude = {
  participants: { select: { id: true, name: true, email: true, role: true } },
  businessEntity: { select: { id: true, name: true, type: true, email: true, phone: true } },
  entityAttendees: {
    select: { id: true, name: true, position: true, email: true, phone: true, businessEntityId: true },
  },
} as const;

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const communications = await prisma.communication.findMany({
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
  notes: z.string().optional().nullable(),
  businessEntityId: z.string().min(1),
  organization: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  contactEmail: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  businessPartnerType: z.nativeEnum(BusinessEntityType).optional().nullable(),
  participantIds: z.array(z.string().min(1)).min(1),
  entityAttendeeIds: z.array(z.string().min(1)).optional(),
});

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

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { participantIds, entityAttendeeIds, ...rest } = createSchema.parse(req.body);
    await assertBusinessEntityExists(rest.businessEntityId);
    const attendeeIds = unique(entityAttendeeIds ?? []);
    await assertEntityAttendees(rest.businessEntityId, attendeeIds);
    const communication = await prisma.communication.create({
      data: {
        ...rest,
        participants: { connect: participantIds.map((id) => ({ id })) },
        entityAttendees: { connect: attendeeIds.map((id) => ({ id })) },
      },
      include: communicationInclude,
    });
    res.status(201).json(communication);
  })
);

const updateSchema = z.object({
  type: z.nativeEnum(CommunicationType).optional(),
  scheduledAt: z.coerce.date().optional(),
  notes: z.string().optional().nullable(),
  businessEntityId: z.string().min(1).optional(),
  organization: z.string().optional().nullable(),
  contactPerson: z.string().optional().nullable(),
  position: z.string().optional().nullable(),
  contactEmail: z.string().optional().nullable(),
  contactPhone: z.string().optional().nullable(),
  businessPartnerType: z.nativeEnum(BusinessEntityType).optional().nullable(),
  participantIds: z.array(z.string().min(1)).optional(),
  entityAttendeeIds: z.array(z.string().min(1)).optional(),
});

router.put(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const communicationId = param(req, "id");
    const { participantIds, entityAttendeeIds, ...rest } = updateSchema.parse(req.body);
    if (rest.businessEntityId) await assertBusinessEntityExists(rest.businessEntityId);

    if (entityAttendeeIds) {
      const existing = await prisma.communication.findUnique({
        where: { id: communicationId },
        select: { businessEntityId: true },
      });
      if (!existing) throw new HttpError(404, "Communication not found");
      const entityId = rest.businessEntityId ?? existing.businessEntityId;
      if (!entityId && entityAttendeeIds.length > 0) {
        throw new HttpError(400, "Attendees must belong to the selected business entity");
      }
      if (entityId) await assertEntityAttendees(entityId, unique(entityAttendeeIds));
    }

    const communication = await prisma.communication
      .update({
        where: { id: communicationId },
        data: {
          ...rest,
          ...(participantIds ? { participants: { set: participantIds.map((id) => ({ id })) } } : {}),
          ...(entityAttendeeIds
            ? { entityAttendees: { set: unique(entityAttendeeIds).map((id) => ({ id })) } }
            : {}),
        },
        include: communicationInclude,
      })
      .catch(() => null);
    if (!communication) throw new HttpError(404, "Communication not found");
    res.json(communication);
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
      throw new HttpError(403, "Only needed people (participants) can update the meeting status");
    }

    const updated = await prisma.communication.update({
      where: { id: communicationId },
      data: { status },
      include: communicationInclude,
    });
    res.json(updated);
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

export default router;
