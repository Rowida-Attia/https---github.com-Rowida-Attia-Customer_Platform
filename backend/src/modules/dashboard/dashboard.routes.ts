import { Router } from "express";
import { CommunicationStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";

const router = Router();

router.use(authenticate);

const METRIC_FIELDS = [
  { key: "totalRevenue", label: "Total Revenue" },
  { key: "successfulOpportunityRate", label: "Successful Opportunity Rate" },
  { key: "partnershipDurationMonths", label: "Partnership Duration" },
  { key: "strategicAlignment", label: "Strategic Alignment" },
  { key: "customerBudgetSize", label: "Customer Budget Size" },
  { key: "points", label: "Points" },
] as const;

type MetricKey = (typeof METRIC_FIELDS)[number]["key"];

const communicationInclude = {
  participants: { select: { id: true, name: true, email: true, role: true } },
  businessEntity: { select: { id: true, name: true, type: true, email: true, phone: true } },
} as const;

/**
 * Members only see accounts in groups they belong to, plus communications
 * they're a participant on or that are tied to those accounts. Admins see everything.
 */
async function memberEntityIds(userId: string): Promise<string[]> {
  const entities = await prisma.businessEntity.findMany({
    where: { groups: { some: { members: { some: { id: userId } } } } },
    select: { id: true },
  });
  return entities.map((e) => e.id);
}

function incompleteFromEntity(entity: {
  id: string;
  name: string;
} & Record<MetricKey, number | null>): { id: string; name: string; missing: string[] } | null {
  const missing = METRIC_FIELDS.filter(({ key }) => entity[key] === null || entity[key] === undefined).map(
    ({ label }) => label
  );
  if (missing.length === 0) return null;
  return { id: entity.id, name: entity.name, missing };
}

router.get(
  "/summary",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const isAdmin = user.role === Role.ADMIN;
    const now = new Date();

    const activityTakeRaw = Number(req.query.activityTake);
    const activityTake =
      Number.isFinite(activityTakeRaw) && activityTakeRaw > 0
        ? Math.min(Math.floor(activityTakeRaw), 50)
        : 10;

    const scopedEntityIds = isAdmin ? null : await memberEntityIds(user.id);

    const entityWhere: Prisma.BusinessEntityWhereInput | undefined =
      scopedEntityIds === null ? undefined : { id: { in: scopedEntityIds } };

    // Communications for a member: participant OR linked to one of their entities.
    const communicationWhere: Prisma.CommunicationWhereInput =
      scopedEntityIds === null
        ? {}
        : {
            OR: [
              { participants: { some: { id: user.id } } },
              ...(scopedEntityIds.length > 0
                ? [{ businessEntityId: { in: scopedEntityIds } }]
                : []),
            ],
          };

    const auditWhere: Prisma.BusinessEntityAuditWhereInput =
      scopedEntityIds === null ? {} : { businessEntityId: { in: scopedEntityIds } };

    const [
      groupCount,
      entityCountByType,
      tierCount,
      entityTotalCount,
      communicationTotalCount,
      upcomingCommunications,
      overdueCommunications,
      entitiesForIncomplete,
      recentAudits,
    ] = await Promise.all([
      prisma.group.count(),
      prisma.businessEntity.groupBy({ by: ["type"], _count: { _all: true } }),
      prisma.tier.count(),
      prisma.businessEntity.count({ where: entityWhere }),
      prisma.communication.count({ where: communicationWhere }),
      prisma.communication.findMany({
        where: {
          ...communicationWhere,
          status: CommunicationStatus.SCHEDULED,
          scheduledAt: { gte: now },
        },
        include: communicationInclude,
        orderBy: { scheduledAt: "asc" },
        take: 5,
      }),
      prisma.communication.findMany({
        where: {
          ...communicationWhere,
          status: CommunicationStatus.SCHEDULED,
          scheduledAt: { lt: now },
        },
        include: communicationInclude,
        orderBy: { scheduledAt: "asc" },
      }),
      prisma.businessEntity.findMany({
        where: {
          ...entityWhere,
          OR: METRIC_FIELDS.map(({ key }) => ({ [key]: null })),
        },
        select: {
          id: true,
          name: true,
          totalRevenue: true,
          successfulOpportunityRate: true,
          partnershipDurationMonths: true,
          strategicAlignment: true,
          customerBudgetSize: true,
          points: true,
        },
        orderBy: { name: "asc" },
      }),
      prisma.businessEntityAudit.findMany({
        where: auditWhere,
        include: {
          changedBy: { select: { id: true, name: true } },
          businessEntity: { select: { id: true, name: true } },
        },
        orderBy: { timestamp: "desc" },
        take: activityTake,
      }),
    ]);

    const incompleteEntities = entitiesForIncomplete
      .map((entity) => incompleteFromEntity(entity))
      .filter((row): row is NonNullable<typeof row> => row !== null);

    res.json({
      groupCount,
      businessEntitiesByType: entityCountByType.map((row) => ({
        type: row.type,
        count: row._count._all,
      })),
      tierCount,
      entityTotalCount,
      communicationTotalCount,
      upcomingCommunications,
      overdueCommunications,
      incompleteEntities,
      recentAudits,
      activityTake,
      activityHasMore: recentAudits.length >= activityTake,
    });
  })
);

export default router;
