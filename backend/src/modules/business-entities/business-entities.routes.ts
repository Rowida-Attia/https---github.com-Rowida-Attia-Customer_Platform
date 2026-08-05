import { Router } from "express";
import { z } from "zod";
import { AuditAction, BusinessEntityType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { assertCanEditBusinessEntity } from "../../utils/businessEntityAccess";

const router = Router();

router.use(authenticate);

const entityInclude = {
  groups: { select: { id: true, name: true } },
  attendees: { orderBy: { createdAt: "asc" } },
} as const;

// Classification is derived from Points, based on the configurable tier thresholds
// (Tier.minScore). Any points below every configured threshold fall back to "Tier 3".
export async function calculateClassification(points: number | null | undefined): Promise<string | null> {
  if (points === null || points === undefined) return null;
  const tiers = await prisma.tier.findMany({
    where: { minScore: { not: null } },
    orderBy: { minScore: "desc" },
  });
  for (const tier of tiers) {
    if (points >= tier.minScore!) return tier.name;
  }
  return "Tier 3";
}

/**
 * Recomputes and persists `classification` for every business entity, e.g. after tier thresholds change.
 * When `changedById` is provided, writes a BusinessEntityAudit row for each reclassified entity.
 */
export async function recalculateAllClassifications(changedById?: string): Promise<number> {
  const entities = await prisma.businessEntity.findMany({
    select: { id: true, points: true, classification: true },
  });
  let reclassified = 0;
  await Promise.all(
    entities
      .filter((entity) => entity.points !== null && entity.points !== undefined)
      .map(async (entity) => {
        const classification = await calculateClassification(entity.points);
        if (classification !== entity.classification) {
          await prisma.businessEntity.update({ where: { id: entity.id }, data: { classification } });
          if (changedById) {
            await prisma.businessEntityAudit.create({
              data: {
                businessEntityId: entity.id,
                action: AuditAction.UPDATE,
                changesJson: JSON.stringify({
                  classification: { from: entity.classification, to: classification },
                }),
                changedById,
              },
            });
          }
          reclassified += 1;
        }
      }),
  );
  return reclassified;
}

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const entities = await prisma.businessEntity.findMany({
      include: entityInclude,
      orderBy: { name: "asc" },
    });
    res.json(entities);
  })
);

router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const entity = await prisma.businessEntity.findUnique({
      where: { id: param(req, "id") },
      include: entityInclude,
    });
    if (!entity) throw new HttpError(404, "Business entity not found");
    res.json(entity);
  })
);

const createSchema = z.object({
  name: z.string().min(1),
  type: z.nativeEnum(BusinessEntityType),
  data: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  phone: z.string().optional().nullable(),
  totalRevenue: z.coerce.number().min(0).optional().nullable(),
  successfulOpportunityRate: z.coerce.number().min(0).max(100).optional().nullable(),
  partnershipDurationMonths: z.coerce.number().int().min(0).optional().nullable(),
  strategicAlignment: z.coerce.number().min(0).max(100).optional().nullable(),
  customerBudgetSize: z.coerce.number().min(0).optional().nullable(),
  points: z.coerce.number().int().min(0).max(100).optional().nullable(),
});

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const parsed = createSchema.parse(req.body);
    const classification = await calculateClassification(parsed.points);
    const entity = await prisma.businessEntity.create({
      data: { ...parsed, classification },
      include: entityInclude,
    });
    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify({ ...parsed, classification }),
        changedById: req.user!.id,
      },
    });
    res.status(201).json(entity);
  })
);

const updateSchema = createSchema.partial();

router.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const parsed = updateSchema.parse(req.body);
    const existing = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Business entity not found");

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, param(req, "id"));

    const nextPoints = "points" in parsed ? parsed.points : existing.points;
    const classification = await calculateClassification(nextPoints);
    const entity = await prisma.businessEntity
      .update({
        where: { id: param(req, "id") },
        data: { ...parsed, classification },
        include: entityInclude,
      })
      .catch(() => null);
    if (!entity) throw new HttpError(404, "Business entity not found");

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({ ...parsed, classification }),
        changedById: req.user!.id,
      },
    });
    res.json(entity);
  })
);

router.delete(
  "/:id",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    await prisma.businessEntity.delete({ where: { id: param(req, "id") } }).catch(() => {
      throw new HttpError(404, "Business entity not found");
    });
    res.status(204).send();
  })
);

const groupAssignSchema = z.object({ groupId: z.string().min(1) });

router.post(
  "/:id/groups",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const { groupId } = groupAssignSchema.parse(req.body);
    const group = await prisma.group.findUnique({ where: { id: groupId }, select: { id: true, name: true } });
    if (!group) throw new HttpError(404, "Business entity or group not found");

    const entity = await prisma.businessEntity
      .update({
        where: { id: param(req, "id") },
        data: { groups: { connect: { id: groupId } } },
        include: entityInclude,
      })
      .catch(() => null);
    if (!entity) throw new HttpError(404, "Business entity or group not found");

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({ groups: { added: [{ id: group.id, name: group.name }] } }),
        changedById: req.user!.id,
      },
    });
    res.json(entity);
  })
);

router.delete(
  "/:id/groups/:groupId",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const groupId = param(req, "groupId");
    const group = await prisma.group.findUnique({ where: { id: groupId }, select: { id: true, name: true } });

    const entity = await prisma.businessEntity
      .update({
        where: { id: param(req, "id") },
        data: { groups: { disconnect: { id: groupId } } },
        include: entityInclude,
      })
      .catch(() => null);
    if (!entity) throw new HttpError(404, "Business entity or group not found");

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({
          groups: {
            removed: [{ id: groupId, name: group?.name ?? groupId }],
          },
        }),
        changedById: req.user!.id,
      },
    });
    res.json(entity);
  })
);

router.get(
  "/:id/audit",
  asyncHandler(async (req, res) => {
    const entity = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!entity) throw new HttpError(404, "Business entity not found");

    const audits = await prisma.businessEntityAudit.findMany({
      where: { businessEntityId: param(req, "id") },
      include: { changedBy: { select: { id: true, name: true, email: true } } },
      orderBy: { timestamp: "desc" },
    });
    res.json(audits);
  })
);

const attendeeCreateSchema = z.object({
  name: z.string().min(1),
  position: z.string().optional().nullable(),
  // Invitations go to this address, so a malformed one is worse than none.
  email: z.string().email().optional().nullable(),
  phone: z.string().optional().nullable(),
});

const attendeeUpdateSchema = attendeeCreateSchema.partial();

/** Ensures the attendee exists and actually belongs to the business entity in the URL. */
async function findAttendeeOrThrow(businessEntityId: string, attendeeId: string) {
  const attendee = await prisma.businessEntityAttendee.findFirst({
    where: { id: attendeeId, businessEntityId },
  });
  if (!attendee) throw new HttpError(404, "Attendee not found");
  return attendee;
}

router.get(
  "/:id/attendees",
  asyncHandler(async (req, res) => {
    const entity = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!entity) throw new HttpError(404, "Business entity not found");

    const attendees = await prisma.businessEntityAttendee.findMany({
      where: { businessEntityId: param(req, "id") },
      orderBy: { createdAt: "asc" },
    });
    res.json(attendees);
  })
);

router.post(
  "/:id/attendees",
  asyncHandler(async (req, res) => {
    const parsed = attendeeCreateSchema.parse(req.body);
    const entityId = param(req, "id");

    const entity = await prisma.businessEntity.findUnique({ where: { id: entityId } });
    if (!entity) throw new HttpError(404, "Business entity not found");

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, entityId);

    const attendee = await prisma.businessEntityAttendee.create({
      data: { ...parsed, businessEntityId: entityId },
    });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entityId,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify({ attendee: { id: attendee.id, ...parsed } }),
        changedById: req.user!.id,
      },
    });

    res.status(201).json(attendee);
  })
);

router.put(
  "/:id/attendees/:attendeeId",
  asyncHandler(async (req, res) => {
    const parsed = attendeeUpdateSchema.parse(req.body);
    const entityId = param(req, "id");

    await findAttendeeOrThrow(entityId, param(req, "attendeeId"));
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, entityId);

    const attendee = await prisma.businessEntityAttendee.update({
      where: { id: param(req, "attendeeId") },
      data: parsed,
    });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entityId,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({ attendee: { id: attendee.id, ...parsed } }),
        changedById: req.user!.id,
      },
    });

    res.json(attendee);
  })
);

router.delete(
  "/:id/attendees/:attendeeId",
  asyncHandler(async (req, res) => {
    const entityId = param(req, "id");
    const attendee = await findAttendeeOrThrow(entityId, param(req, "attendeeId"));
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, entityId);

    await prisma.businessEntityAttendee.delete({ where: { id: attendee.id } });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entityId,
        action: AuditAction.DELETE,
        changesJson: JSON.stringify({ attendee: { id: attendee.id, name: attendee.name } }),
        changedById: req.user!.id,
      },
    });

    res.status(204).send();
  })
);

export default router;
