import { Router } from "express";
import { z } from "zod";
import { AuditAction, CommunicationStatus, EntityProductStatus, RelationshipHealth, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { assertCanEditBusinessEntity } from "../../utils/businessEntityAccess";
import { fieldDiffs } from "../../utils/auditDiff";

const BRIEF_AUDIT_KEYS = [
  "verdictEn",
  "verdictAr",
  "achievementsEn",
  "achievementsAr",
  "challengesEn",
  "challengesAr",
  "growthEn",
  "growthAr",
  "experienceEn",
  "experienceAr",
  "cadenceEn",
  "cadenceAr",
  "engagementEn",
  "engagementAr",
  "nextStepEn",
  "nextStepAr",
  "healthOverride",
  "healthOverrideReason",
  "yoyProgressOverride",
] as const;

// Backs the "Executive Briefing" redesign of the customer profile
// (docs/design/customer-profile-executive-briefing.md). Deliberately its own
// module/route file rather than folding into business-entities.routes.ts —
// that file is under active concurrent development elsewhere, so this keeps
// the merge surface to a single mount line in app.ts.

const router = Router();

router.use(authenticate);

async function findEntityOrThrow(businessEntityId: string) {
  const entity = await prisma.businessEntity.findUnique({
    where: { id: businessEntityId },
    select: { id: true, accountOwner: { select: { id: true, name: true } } },
  });
  if (!entity) throw new HttpError(404, "Business entity not found");
  return entity;
}

/**
 * Health formula (spec §5): blocked products + weak YoY progress outweighs
 * everything else; strong YoY progress with recent contact reads as growing;
 * long contact silence reads as at-risk on its own. Otherwise stable.
 * `healthOverride` on EntityBrief always wins when set — this is the fallback.
 */
function computeHealth(input: {
  blockedProductCount: number;
  revenueYoyPercent: number | null;
  lastContactDays: number | null;
}): RelationshipHealth {
  const { blockedProductCount, revenueYoyPercent, lastContactDays } = input;
  if (blockedProductCount >= 1 && revenueYoyPercent !== null && revenueYoyPercent < 40) {
    return RelationshipHealth.AT_RISK;
  }
  if (revenueYoyPercent !== null && revenueYoyPercent >= 10 && lastContactDays !== null && lastContactDays <= 30) {
    return RelationshipHealth.GROWING;
  }
  if (lastContactDays !== null && lastContactDays > 90) {
    return RelationshipHealth.AT_RISK;
  }
  return RelationshipHealth.STABLE;
}

function daysAgo(date: Date | null): number | null {
  if (!date) return null;
  return Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
}

// --- Aggregate briefing read ------------------------------------------------
// Everything Zone 0-4 need in one round trip: brief text, revenue + YoY,
// product basket breakdown, last/next contact, and the derived health.

router.get(
  "/:id/briefing",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    const entity = await findEntityOrThrow(businessEntityId);

    const [brief, revenuePeriods, entityProducts, lastContact, nextTouch] = await Promise.all([
      prisma.entityBrief.findUnique({
        where: { businessEntityId },
        include: { updatedBy: { select: { id: true, name: true } } },
      }),
      prisma.revenuePeriod.findMany({ where: { businessEntityId }, orderBy: { year: "asc" } }),
      prisma.entityProduct.findMany({
        where: { businessEntityId },
        include: { product: true },
        orderBy: { updatedAt: "asc" },
      }),
      prisma.communication.findFirst({
        where: { businessEntityId, status: CommunicationStatus.COMPLETED },
        orderBy: { scheduledAt: "desc" },
        select: { scheduledAt: true, type: true },
      }),
      prisma.communication.findFirst({
        where: { businessEntityId, status: CommunicationStatus.SCHEDULED, scheduledAt: { gte: new Date() } },
        orderBy: { scheduledAt: "asc" },
        select: { scheduledAt: true, type: true },
      }),
    ]);

    const ytdPeriod = revenuePeriods.find((r) => r.isYtd) ?? null;
    const priorYearPeriod = ytdPeriod
      ? (revenuePeriods.find((r) => !r.isYtd && r.year === ytdPeriod.year - 1) ?? null)
      : (revenuePeriods.filter((r) => !r.isYtd).sort((a, b) => b.year - a.year)[0] ?? null);
    const yoyPercent =
      ytdPeriod && priorYearPeriod && priorYearPeriod.amountSar > 0
        ? Math.round((ytdPeriod.amountSar / priorYearPeriod.amountSar) * 1000) / 10
        : null;

    const basket = {
      active: entityProducts.filter((p) => p.status === EntityProductStatus.ACTIVE).length,
      blocked: entityProducts.filter((p) => p.status === EntityProductStatus.BLOCKED).length,
      planned: entityProducts.filter((p) => p.status === EntityProductStatus.PLANNED).length,
      products: entityProducts,
    };

    const lastContactDays = daysAgo(lastContact?.scheduledAt ?? null);
    const yoyProgress = brief?.yoyProgressOverride ?? null;

    const derivedHealth = computeHealth({
      blockedProductCount: basket.blocked,
      revenueYoyPercent: yoyProgress ?? yoyPercent,
      lastContactDays,
    });

    res.json({
      brief,
      accountOwner: entity.accountOwner,
      health: brief?.healthOverride ?? derivedHealth,
      healthIsOverride: !!brief?.healthOverride,
      derivedHealth,
      yoyProgress,
      revenue: {
        ytdAmount: ytdPeriod?.amountSar ?? null,
        ytdYear: ytdPeriod?.year ?? null,
        priorYearAmount: priorYearPeriod?.amountSar ?? null,
        priorYear: priorYearPeriod?.year ?? null,
        yoyPercent,
        asOf: ytdPeriod?.asOf ?? null,
      },
      basket,
      lastContact: lastContact ? { at: lastContact.scheduledAt, type: lastContact.type, days: lastContactDays } : null,
      nextTouch: nextTouch ? { at: nextTouch.scheduledAt, type: nextTouch.type } : null,
    });
  })
);

// --- Brief narrative (Zone 1 + Zone 3) --------------------------------------

const briefSchema = z.object({
  verdictEn: z.string().trim().max(500).optional().nullable(),
  verdictAr: z.string().trim().max(500).optional().nullable(),
  achievementsEn: z.string().trim().max(2000).optional().nullable(),
  achievementsAr: z.string().trim().max(2000).optional().nullable(),
  challengesEn: z.string().trim().max(2000).optional().nullable(),
  challengesAr: z.string().trim().max(2000).optional().nullable(),
  growthEn: z.string().trim().max(2000).optional().nullable(),
  growthAr: z.string().trim().max(2000).optional().nullable(),
  experienceEn: z.string().trim().max(2000).optional().nullable(),
  experienceAr: z.string().trim().max(2000).optional().nullable(),
  cadenceEn: z.string().trim().max(2000).optional().nullable(),
  cadenceAr: z.string().trim().max(2000).optional().nullable(),
  engagementEn: z.string().trim().max(2000).optional().nullable(),
  engagementAr: z.string().trim().max(2000).optional().nullable(),
  nextStepEn: z.string().trim().max(500).optional().nullable(),
  nextStepAr: z.string().trim().max(500).optional().nullable(),
  healthOverride: z.nativeEnum(RelationshipHealth).optional().nullable(),
  healthOverrideReason: z.string().trim().max(500).optional().nullable(),
  yoyProgressOverride: z.coerce.number().min(0).max(1000).optional().nullable(),
});

router.put(
  "/:id/brief",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, businessEntityId);

    const parsed = briefSchema.parse(req.body);
    const previous = await prisma.entityBrief.findUnique({ where: { businessEntityId } });
    const brief = await prisma.entityBrief.upsert({
      where: { businessEntityId },
      update: { ...parsed, reviewedAt: new Date(), updatedById: req.user!.id },
      create: { ...parsed, businessEntityId, reviewedAt: new Date(), updatedById: req.user!.id },
      include: { updatedBy: { select: { id: true, name: true } } },
    });

    const beforeRecord = (previous ?? {}) as Record<string, unknown>;
    const fields = fieldDiffs(beforeRecord, parsed as Record<string, unknown>, BRIEF_AUDIT_KEYS);
    if (Object.keys(fields).length > 0) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId,
          action: previous ? AuditAction.UPDATE : AuditAction.CREATE,
          changesJson: JSON.stringify({ brief: { fields } }),
          changedById: req.user!.id,
        },
      });
    }

    res.json(brief);
  })
);

// --- Revenue (Zone 2 signal strip) ------------------------------------------

// Full yearly breakdown (up to the last 10 full years + the current YTD row)
// for the "Revenue history" popup — distinct from the ytdAmount edit-audit
// trail, which only shows when the figure itself was changed.
router.get(
  "/:id/revenue",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);

    const periods = await prisma.revenuePeriod.findMany({
      where: { businessEntityId },
      orderBy: { year: "desc" },
      take: 11,
      include: { updatedBy: { select: { id: true, name: true } } },
    });
    res.json(periods);
  })
);

const revenueSchema = z.object({
  ytdYear: z.coerce.number().int().min(2000).max(2100),
  ytdAmount: z.coerce.number().min(0),
  priorYear: z.coerce.number().int().min(2000).max(2100),
  priorYearAmount: z.coerce.number().min(0),
});

router.put(
  "/:id/revenue",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, businessEntityId);

    const parsed = revenueSchema.parse(req.body);
    const currentYear = new Date().getFullYear();
    // Revenue edit is current-year (YTD) only; ignore client-supplied ytdYear.
    const ytdYear = currentYear;
    const ytdAmount = parsed.ytdAmount;
    const priorYear = parsed.priorYear;
    const priorYearAmount = parsed.priorYearAmount;
    const existingPeriods = await prisma.revenuePeriod.findMany({ where: { businessEntityId } });
    const prevYtd = existingPeriods.find((r) => r.isYtd && r.year === ytdYear);
    const prevPrior = existingPeriods.find((r) => !r.isYtd && r.year === priorYear);

    const asOf = new Date();
    const updatedById = req.user!.id;
    await prisma.$transaction([
      prisma.revenuePeriod.upsert({
        where: { businessEntityId_year_isYtd: { businessEntityId, year: ytdYear, isYtd: true } },
        update: { amountSar: ytdAmount, asOf, updatedById },
        create: { businessEntityId, year: ytdYear, amountSar: ytdAmount, isYtd: true, asOf, updatedById },
      }),
      prisma.revenuePeriod.upsert({
        where: { businessEntityId_year_isYtd: { businessEntityId, year: priorYear, isYtd: false } },
        update: { amountSar: priorYearAmount, updatedById },
        create: { businessEntityId, year: priorYear, amountSar: priorYearAmount, isYtd: false, updatedById },
      }),
    ]);

    const fields = fieldDiffs(
      {
        ytdYear: prevYtd?.year ?? null,
        ytdAmount: prevYtd?.amountSar ?? null,
        priorYear: prevPrior?.year ?? null,
        priorYearAmount: prevPrior?.amountSar ?? null,
      },
      { ytdYear, ytdAmount, priorYear, priorYearAmount },
      ["ytdYear", "ytdAmount", "priorYear", "priorYearAmount"] as const,
    );
    if (Object.keys(fields).length > 0) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId,
          action: prevYtd || prevPrior ? AuditAction.UPDATE : AuditAction.CREATE,
          changesJson: JSON.stringify({ revenue: { fields } }),
          changedById: req.user!.id,
        },
      });
    }

    const periods = await prisma.revenuePeriod.findMany({ where: { businessEntityId }, orderBy: { year: "asc" } });
    res.json(periods);
  })
);

// Creating / editing a past year's total from the "Revenue history" popup.
// Deliberately admin-only (stricter than assertCanEditBusinessEntity's
// group-membership path) since it rewrites historical figures rather than
// the current YTD.
const revenuePeriodSchema = z.object({
  amountSar: z.coerce.number().min(0),
});

const createRevenuePeriodSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  amountSar: z.coerce.number().min(0),
});

router.post(
  "/:id/revenue",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    if (req.user!.role !== Role.ADMIN) {
      throw new HttpError(403, "Only admins can add past revenue years");
    }

    const { year, amountSar } = createRevenuePeriodSchema.parse(req.body);

    const duplicate = await prisma.revenuePeriod.findFirst({
      where: { businessEntityId, year, isYtd: false },
      select: { id: true },
    });
    if (duplicate) {
      throw new HttpError(409, "A revenue record for this year already exists");
    }

    const period = await prisma.revenuePeriod.create({
      data: { businessEntityId, year, amountSar, isYtd: false, updatedById: req.user!.id },
      include: { updatedBy: { select: { id: true, name: true } } },
    });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId,
        action: AuditAction.CREATE,
        changesJson: JSON.stringify({
          revenue: { year, fields: { amountSar: { before: null, after: amountSar } } },
        }),
        changedById: req.user!.id,
      },
    });

    res.status(201).json(period);
  })
);

router.put(
  "/:id/revenue/:periodId",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    if (req.user!.role !== Role.ADMIN) {
      throw new HttpError(403, "Only admins can edit past revenue years");
    }

    const periodId = param(req, "periodId");
    const { amountSar } = revenuePeriodSchema.parse(req.body);

    const existing = await prisma.revenuePeriod.findFirst({ where: { id: periodId, businessEntityId } });
    if (!existing) throw new HttpError(404, "Revenue period not found");

    const period = await prisma.revenuePeriod.update({
      where: { id: periodId },
      data: { amountSar, updatedById: req.user!.id },
      include: { updatedBy: { select: { id: true, name: true } } },
    });

    // Kept separate from the ytdAmount/priorYearAmount keys used by the main
    // card's history toggles — this is a standalone per-year correction, not
    // a change to "this year" or "the prior year" as currently defined.
    if (existing.amountSar !== amountSar) {
      await prisma.businessEntityAudit.create({
        data: {
          businessEntityId,
          action: AuditAction.UPDATE,
          changesJson: JSON.stringify({
            revenue: { year: existing.year, fields: { amountSar: { before: existing.amountSar, after: amountSar } } },
          }),
          changedById: req.user!.id,
        },
      });
    }

    res.json(period);
  })
);

// --- Product basket (Zone 3 engagement) -------------------------------------

router.get(
  "/catalog/products",
  asyncHandler(async (_req, res) => {
    const products = await prisma.product.findMany({ where: { active: true }, orderBy: { nameEn: "asc" } });
    res.json(products);
  })
);

const entityProductSchema = z.object({
  productId: z.string().min(1),
  status: z.nativeEnum(EntityProductStatus),
  notes: z.string().trim().max(300).optional().nullable(),
});

router.put(
  "/:id/products",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, businessEntityId);

    const { productId, status, notes } = entityProductSchema.parse(req.body);
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new HttpError(404, "Product not found");

    const previous = await prisma.entityProduct.findUnique({
      where: { businessEntityId_productId: { businessEntityId, productId } },
      include: { product: true },
    });

    const entityProduct = await prisma.entityProduct.upsert({
      where: { businessEntityId_productId: { businessEntityId, productId } },
      update: { status, notes },
      create: { businessEntityId, productId, status, notes },
      include: { product: true },
    });

    const productName = product.nameEn || product.nameAr || productId;
    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId,
        action: previous ? AuditAction.UPDATE : AuditAction.CREATE,
        changesJson: JSON.stringify({
          product: {
            id: productId,
            name: productName,
            fields: previous
              ? fieldDiffs(
                  { status: previous.status, notes: previous.notes ?? null },
                  { status, notes: notes ?? null },
                  ["status", "notes"] as const,
                )
              : {
                  status: { before: null, after: status },
                  notes: { before: null, after: notes ?? null },
                },
          },
        }),
        changedById: req.user!.id,
      },
    });

    res.json(entityProduct);
  })
);

router.delete(
  "/:id/products/:productId",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role, businessEntityId);

    const productId = param(req, "productId");
    const existing = await prisma.entityProduct.findUnique({
      where: { businessEntityId_productId: { businessEntityId, productId } },
      include: { product: true },
    });
    if (!existing) throw new HttpError(404, "This entity is not linked to that product");

    await prisma.entityProduct.delete({
      where: { businessEntityId_productId: { businessEntityId, productId } },
    });

    await prisma.businessEntityAudit.create({
      data: {
        businessEntityId,
        action: AuditAction.DELETE,
        changesJson: JSON.stringify({
          product: {
            id: productId,
            name: existing.product.nameEn || existing.product.nameAr || productId,
            fields: {
              status: { before: existing.status, after: null },
              notes: { before: existing.notes ?? null, after: null },
            },
          },
        }),
        changedById: req.user!.id,
      },
    });

    res.status(204).send();
  })
);

export default router;
