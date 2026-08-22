import { Router } from "express";
import { z } from "zod";
import { AuditAction, BusinessEntityType, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate, requireRole } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { assertCanEditBusinessEntity } from "../../utils/businessEntityAccess";
import { afterSnapshot, fieldDiffs } from "../../utils/auditDiff";
import { deleteLogoFile, logoMimeType, logoPath, logoUpload } from "./logo-storage";

const ENTITY_AUDIT_KEYS = [
  "name",
  "type",
  "data",
  "email",
  "phone",
  "totalRevenue",
  "successfulOpportunityRate",
  "partnershipDurationMonths",
  "strategicAlignment",
  "customerBudgetSize",
  "points",
  "classification",
  "satisfactionScore",
  "numberOfProductsInvolved",
  "growthOpportunities",
  "annualRenewalRate",
  "paymentCommitment",
  "productPortfolio",
  "logoUrl",
  "accountOwnerId",
] as const;

const ATTENDEE_AUDIT_KEYS = ["name", "position", "email", "phone"] as const;

const router = Router();

router.use(authenticate);

const entityInclude = {
  groups: { select: { id: true, name: true } },
  attendees: { orderBy: { createdAt: "asc" } },
  accountOwner: { select: { id: true, name: true } },
} as const;

const WEIGHT_TOTAL_EPSILON = 0.001;
const WEIGHTABLE_METRIC_KEYS = [
  "totalRevenue",
  "successfulOpportunityRate",
  "partnershipDurationMonths",
  "strategicAlignment",
  "customerBudgetSize",
] as const;
type WeightableMetricKey = (typeof WEIGHTABLE_METRIC_KEYS)[number];

function isWeightableMetricKey(key: string): key is WeightableMetricKey {
  return (WEIGHTABLE_METRIC_KEYS as readonly string[]).includes(key);
}

/**
 * Auto-scoring only kicks in once active ScoringCriterion weights sum to exactly
 * 100 — otherwise `points` stays whatever was manually entered (today's
 * behavior), so a partially configured scoring setup never overrides anything.
 * Returns null when weighted mode isn't fully configured.
 */
export async function computeWeightedPoints(
  entity: Partial<Record<WeightableMetricKey, number | null | undefined>>
): Promise<number | null> {
  const criteria = await prisma.scoringCriterion.findMany({ where: { isActive: true } });
  if (criteria.length === 0) return null;

  const weightTotal = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (Math.abs(weightTotal - 100) > WEIGHT_TOTAL_EPSILON) return null;

  let score = 0;
  for (const criterion of criteria) {
    if (!isWeightableMetricKey(criterion.key)) continue;
    const raw = entity[criterion.key];
    if (raw === null || raw === undefined || criterion.maxValue <= 0) continue;
    const normalized = Math.max(0, Math.min(1, raw / criterion.maxValue));
    score += normalized * 100 * (criterion.weight / 100);
  }
  return Math.round(score);
}

/** Recomputes weighted `points` for every entity once active criteria weights sum to 100. No-op otherwise. */
export async function recalculateAllWeightedScores(changedById?: string): Promise<number> {
  const criteria = await prisma.scoringCriterion.findMany({ where: { isActive: true } });
  const weightTotal = criteria.reduce((sum, c) => sum + c.weight, 0);
  if (criteria.length === 0 || Math.abs(weightTotal - 100) > WEIGHT_TOTAL_EPSILON) return 0;

  const entities = await prisma.businessEntity.findMany({
    select: {
      id: true,
      points: true,
      classification: true,
      totalRevenue: true,
      successfulOpportunityRate: true,
      partnershipDurationMonths: true,
      strategicAlignment: true,
      customerBudgetSize: true,
    },
  });

  let updated = 0;
  for (const entity of entities) {
    const points = await computeWeightedPoints(entity);
    if (points === null || points === entity.points) continue;
    const classification = await calculateClassification(points);
    await prisma.businessEntity.update({ where: { id: entity.id }, data: { points, classification } });
    if (changedById) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId: entity.id,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({
            points: { from: entity.points, to: points },
            classification: { from: entity.classification, to: classification },
            reason: "weighted scoring criteria updated",
          }),
          changedById,
        },
      });
    }
    updated += 1;
  }
  return updated;
}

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

router.get(
  "/:id/logo",
  asyncHandler(async (req, res) => {
    const entity = await prisma.businessEntity.findUnique({
      where: { id: param(req, "id") },
      select: { logoUrl: true },
    });
    if (!entity?.logoUrl) throw new HttpError(404, "Logo not found");

    res.sendFile(
      logoPath(entity.logoUrl),
      {
        headers: {
          "Content-Type": logoMimeType(entity.logoUrl),
          "Cache-Control": "private, max-age=300",
        },
      },
      (err) => {
        if (err && !res.headersSent) res.status(404).json({ message: "File is missing from storage" });
      },
    );
  }),
);

router.post(
  "/:id/logo",
  (req, res, next) => {
    logoUpload(req, res, (err: unknown) => {
      if (err) return next(new HttpError(400, err instanceof Error ? err.message : "Upload failed"));
      next();
    });
  },
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) throw new HttpError(400, "No image was uploaded");

    const existing = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!existing) {
      deleteLogoFile(file.filename);
      throw new HttpError(404, "Business entity not found");
    }

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, param(req, "id"));

    const entity = await prisma.businessEntity.update({
      where: { id: existing.id },
      data: { logoUrl: file.filename },
      include: entityInclude,
    });

    if (existing.logoUrl && existing.logoUrl !== file.filename) {
      deleteLogoFile(existing.logoUrl);
    }

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({
          logoUrl: { from: existing.logoUrl, to: file.filename },
        }),
        changedById: req.user!.id,
      },
    });

    res.json(entity);
  }),
);

router.delete(
  "/:id/logo",
  asyncHandler(async (req, res) => {
    const existing = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Business entity not found");

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, param(req, "id"));

    const entity = await prisma.businessEntity.update({
      where: { id: existing.id },
      data: { logoUrl: null },
      include: entityInclude,
    });

    if (existing.logoUrl) deleteLogoFile(existing.logoUrl);

    if (existing.logoUrl) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId: entity.id,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({
            logoUrl: { from: existing.logoUrl, to: null },
          }),
          changedById: req.user!.id,
        },
      });
    }

    res.json(entity);
  }),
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
  strategicAlignment: z.coerce.number().min(0).max(10).optional().nullable(),
  customerBudgetSize: z.coerce.number().min(0).optional().nullable(),
  points: z.coerce.number().int().min(0).max(100).optional().nullable(),
  satisfactionScore: z.coerce.number().min(0).max(100).optional().nullable(),
  // Partner only
  numberOfProductsInvolved: z.coerce.number().int().min(0).optional().nullable(),
  growthOpportunities: z.coerce.number().min(0).optional().nullable(),
  // End User only
  annualRenewalRate: z.coerce.number().min(0).max(100).optional().nullable(),
  paymentCommitment: z.coerce.number().min(0).optional().nullable(),
  productPortfolio: z.coerce.number().int().min(0).optional().nullable(),
  accountOwnerId: z.string().min(1).optional().nullable(),
});

async function assertAccountOwnerExists(accountOwnerId: string | null | undefined): Promise<void> {
  if (!accountOwnerId) return;
  const owner = await prisma.user.findUnique({ where: { id: accountOwnerId }, select: { id: true } });
  if (!owner) throw new HttpError(400, "Account owner not found");
}

router.post(
  "/",
  requireRole(Role.ADMIN),
  asyncHandler(async (req, res) => {
    const parsed = createSchema.parse(req.body);
    await assertAccountOwnerExists(parsed.accountOwnerId);
    const weightedPoints = await computeWeightedPoints(parsed);
    const points = weightedPoints ?? parsed.points;
    const classification = await calculateClassification(points);
    const entity = await prisma.businessEntity.create({
      data: { ...parsed, points, classification },
      include: entityInclude,
    });
    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entity.id,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify({ ...parsed, points, classification }),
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
    await assertAccountOwnerExists(parsed.accountOwnerId);
    const existing = await prisma.businessEntity.findUnique({ where: { id: param(req, "id") } });
    if (!existing) throw new HttpError(404, "Business entity not found");

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, param(req, "id"));

    // Merge onto the existing row so weighted scoring sees every metric, not
    // just the ones included in this particular (possibly partial) update.
    const merged = { ...existing, ...parsed };
    const weightedPoints = await computeWeightedPoints(merged);
    const nextPoints = weightedPoints ?? ("points" in parsed ? parsed.points : existing.points);
    const classification = await calculateClassification(nextPoints);
    const entity = await prisma.businessEntity
      .update({
        where: { id: param(req, "id") },
        data: { ...parsed, points: nextPoints, classification },
        include: entityInclude,
      })
      .catch(() => null);
    if (!entity) throw new HttpError(404, "Business entity not found");

    const afterValues = { ...parsed, points: nextPoints, classification };
    const fields = fieldDiffs(
      existing as Record<string, unknown>,
      afterValues as Record<string, unknown>,
      ENTITY_AUDIT_KEYS,
    );
    // Dual-write top-level after values so dashboard / field-history still
    // see snapshots, plus explicit before/after under `fields`.
    if (Object.keys(fields).length > 0) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId: entity.id,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({
            ...afterSnapshot(fields),
            fields,
          }),
          changedById: req.user!.id,
        },
      });
    }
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

/**
 * Mirrors the frontend's client-side check (attendee-form.util.ts) so the API
 * doesn't rely on the browser to be the only thing standing between a user and
 * a duplicate contact. SQLite has no case-insensitive `mode: "insensitive"`
 * filter in Prisma, so the comparison happens in JS instead of in the query.
 * `excludeId` skips the attendee being edited, so renaming someone to their
 * current name/email isn't flagged as a clash with themselves.
 */
async function assertNoDuplicateAttendee(
  businessEntityId: string,
  name: string,
  email: string | null | undefined,
  excludeId?: string
): Promise<void> {
  const existing = await prisma.businessEntityAttendee.findMany({
    where: { businessEntityId },
    select: { id: true, name: true, email: true },
  });
  const wantedName = name.trim().toLowerCase();
  const wantedEmail = email?.trim().toLowerCase() || null;
  const duplicate = existing.find((attendee) => {
    if (excludeId && attendee.id === excludeId) return false;
    if (attendee.name.trim().toLowerCase() === wantedName) return true;
    const existingEmail = attendee.email?.trim().toLowerCase();
    return !!wantedEmail && !!existingEmail && existingEmail === wantedEmail;
  });
  if (duplicate) {
    throw new HttpError(409, `${name} is already an attendee of this business entity.`);
  }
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

    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, entityId);
    await assertNoDuplicateAttendee(entityId, parsed.name, parsed.email);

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

    const existing = await findAttendeeOrThrow(entityId, param(req, "attendeeId"));
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, entityId);
    await assertNoDuplicateAttendee(
      entityId,
      parsed.name ?? existing.name,
      parsed.email !== undefined ? parsed.email : existing.email,
      existing.id
    );

    const attendee = await prisma.businessEntityAttendee.update({
      where: { id: param(req, "attendeeId") },
      data: parsed,
    });

    const attendeeFields = fieldDiffs(
      existing as unknown as Record<string, unknown>,
      parsed as Record<string, unknown>,
      ATTENDEE_AUDIT_KEYS,
    );
    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId: entityId,
        action: AuditAction.UPDATE,
        changesJson: JSON.stringify({
          attendee: {
            id: attendee.id,
            name: attendee.name,
            ...(Object.keys(attendeeFields).length > 0
              ? { fields: attendeeFields }
              : { ...parsed }),
          },
        }),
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
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, entityId);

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

// --- Summary card ------------------------------------------------------------
// Single data source reused by both the on-screen customer card and the
// printable snapshot report. Read access matches the rest of this module's
// GET routes (open to any authenticated user, no group scoping).

router.get(
  "/:id/summary-card",
  asyncHandler(async (req, res) => {
    const entityId = param(req, "id");
    const entity = await prisma.businessEntity.findUnique({ where: { id: entityId }, include: entityInclude });
    if (!entity) throw new HttpError(404, "Business entity not found");

    const now = new Date();
    const [upcomingMeeting, recentCommunications, openTasks, recentAudits] = await Promise.all([
      prisma.communication.findFirst({
        where: { businessEntityId: entityId, isAdHoc: false, status: "SCHEDULED", scheduledAt: { gte: now } },
        orderBy: { scheduledAt: "asc" },
      }),
      prisma.communication.findMany({
        where: { businessEntityId: entityId, isAdHoc: false },
        include: { minute: true },
        orderBy: { scheduledAt: "desc" },
        take: 5,
      }),
      prisma.task.findMany({
        where: { businessEntityId: entityId, status: { in: ["OPEN", "IN_PROGRESS"] } },
        include: { assignee: { select: { id: true, name: true } } },
        orderBy: { dueDate: "asc" },
      }),
      prisma.businessEntityAudit.findMany({
        where: { businessEntityId: entityId },
        include: { changedBy: { select: { id: true, name: true } } },
        orderBy: { timestamp: "desc" },
        take: 10,
      }),
    ]);

    res.json({ entity, upcomingMeeting, recentCommunications, openTasks, recentAudits });
  })
);

export default router;
