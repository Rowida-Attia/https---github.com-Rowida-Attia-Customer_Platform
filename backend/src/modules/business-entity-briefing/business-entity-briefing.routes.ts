import { Router } from "express";
import { z } from "zod";
import { CommunicationStatus, EntityProductStatus, RelationshipHealth, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { HttpError } from "../../middleware/errorHandler";
import { param } from "../../utils/params";
import { assertCanEditBusinessEntity } from "../../utils/businessEntityAccess";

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
    const derivedHealth = computeHealth({
      blockedProductCount: basket.blocked,
      revenueYoyPercent: yoyPercent,
      lastContactDays,
    });

    res.json({
      brief,
      accountOwner: entity.accountOwner,
      health: brief?.healthOverride ?? derivedHealth,
      healthIsOverride: !!brief?.healthOverride,
      derivedHealth,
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
  nextStepEn: z.string().trim().max(500).optional().nullable(),
  nextStepAr: z.string().trim().max(500).optional().nullable(),
  healthOverride: z.nativeEnum(RelationshipHealth).optional().nullable(),
  healthOverrideReason: z.string().trim().max(500).optional().nullable(),
});

router.put(
  "/:id/brief",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, businessEntityId);

    const parsed = briefSchema.parse(req.body);
    const brief = await prisma.entityBrief.upsert({
      where: { businessEntityId },
      update: { ...parsed, reviewedAt: new Date(), updatedById: req.user!.id },
      create: { ...parsed, businessEntityId, reviewedAt: new Date(), updatedById: req.user!.id },
      include: { updatedBy: { select: { id: true, name: true } } },
    });
    res.json(brief);
  })
);

// --- Revenue (Zone 2 signal strip) ------------------------------------------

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
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, businessEntityId);

    const { ytdYear, ytdAmount, priorYear, priorYearAmount } = revenueSchema.parse(req.body);
    const asOf = new Date();
    await prisma.$transaction([
      prisma.revenuePeriod.upsert({
        where: { businessEntityId_year_isYtd: { businessEntityId, year: ytdYear, isYtd: true } },
        update: { amountSar: ytdAmount, asOf },
        create: { businessEntityId, year: ytdYear, amountSar: ytdAmount, isYtd: true, asOf },
      }),
      prisma.revenuePeriod.upsert({
        where: { businessEntityId_year_isYtd: { businessEntityId, year: priorYear, isYtd: false } },
        update: { amountSar: priorYearAmount },
        create: { businessEntityId, year: priorYear, amountSar: priorYearAmount, isYtd: false },
      }),
    ]);

    const periods = await prisma.revenuePeriod.findMany({ where: { businessEntityId }, orderBy: { year: "asc" } });
    res.json(periods);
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
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, businessEntityId);

    const { productId, status, notes } = entityProductSchema.parse(req.body);
    const product = await prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new HttpError(404, "Product not found");

    const entityProduct = await prisma.entityProduct.upsert({
      where: { businessEntityId_productId: { businessEntityId, productId } },
      update: { status, notes },
      create: { businessEntityId, productId, status, notes },
      include: { product: true },
    });
    res.json(entityProduct);
  })
);

router.delete(
  "/:id/products/:productId",
  asyncHandler(async (req, res) => {
    const businessEntityId = param(req, "id");
    await findEntityOrThrow(businessEntityId);
    await assertCanEditBusinessEntity(req.user!.id, req.user!.role === Role.ADMIN, businessEntityId);

    await prisma.entityProduct
      .delete({ where: { businessEntityId_productId: { businessEntityId, productId: param(req, "productId") } } })
      .catch(() => {
        throw new HttpError(404, "This entity is not linked to that product");
      });
    res.status(204).send();
  })
);

export default router;
