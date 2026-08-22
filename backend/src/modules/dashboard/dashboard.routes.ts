import { Router } from "express";
import { CommunicationStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";
import { ensureOverdueMeetingFollowUps, isMeetingPastEnd } from "../../utils/meetingFollowUp";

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
  coordinator: { select: { id: true, name: true, email: true, role: true } },
  businessEntity: { select: { id: true, name: true, type: true, email: true, phone: true } },
  entityAttendees: {
    select: { id: true, name: true, position: true, email: true, phone: true, businessEntityId: true },
  },
  attachments: {
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

/**
 * Members only see accounts in groups they belong to, plus communications
 * they're a participant on or that are tied to those accounts. Admins see
 * everything. CEO, CEO Office, and Customer Experience Group also see everything —
 * unlike a MEMBER they aren't expected to belong to a business-entity group
 * by default, and their oversight role spans the whole customer base.
 */
function isUnscopedDashboardRole(role: Role): boolean {
  return (
    role === Role.ADMIN ||
    role === Role.CEO ||
    role === Role.CEO_OFFICE ||
    role === Role.CUSTOMER_EXPERIENCE_GROUP
  );
}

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

const GROWTH_WINDOW_DAYS = 90;

interface RevenueChangeEntry {
  timestamp: Date;
  totalRevenue: number | null;
}

/**
 * Walks an entity's audit trail (oldest first) to reconstruct what
 * `totalRevenue` was at any point in time — audits only ever store the
 * submitted values at that moment, not a before/after diff, so this replays
 * them forward the same way the entity's real value was built up.
 */
function revenueAtOrBefore(history: RevenueChangeEntry[], cutoff: Date): number | null {
  let value: number | null = null;
  for (const entry of history) {
    if (entry.timestamp > cutoff) break;
    if (entry.totalRevenue !== null) value = entry.totalRevenue;
  }
  return value;
}

/**
 * Average % change in `totalRevenue` over the trailing window, per tier and
 * overall. Entities with no comparable past value (created within the window
 * with no earlier snapshot, or missing revenue) are excluded rather than
 * skewing the average with a fabricated baseline.
 */
async function computeCustomerGrowth(
  entityWhere: Prisma.BusinessEntityWhereInput | undefined
): Promise<{ overall: number | null; byTier: { tier: string; growthPercent: number | null; sampleSize: number }[] }> {
  const entities = await prisma.businessEntity.findMany({
    where: entityWhere,
    select: {
      id: true,
      classification: true,
      totalRevenue: true,
      audits: { select: { timestamp: true, changesJson: true }, orderBy: { timestamp: "asc" } },
    },
  });

  const cutoff = new Date(Date.now() - GROWTH_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const changesByTier = new Map<string, number[]>();
  const allChanges: number[] = [];

  for (const entity of entities) {
    if (entity.totalRevenue === null || entity.totalRevenue === undefined) continue;
    const history: RevenueChangeEntry[] = entity.audits.map((audit) => {
      let totalRevenue: number | null = null;
      try {
        const parsed = JSON.parse(audit.changesJson) as { totalRevenue?: unknown };
        if (typeof parsed.totalRevenue === "number") totalRevenue = parsed.totalRevenue;
      } catch {
        // Malformed/legacy audit rows just contribute no revenue snapshot.
      }
      return { timestamp: audit.timestamp, totalRevenue };
    });

    const past = revenueAtOrBefore(history, cutoff) ?? revenueAtOrBefore(history, new Date());
    if (past === null || past <= 0) continue;

    const changePercent = ((entity.totalRevenue - past) / past) * 100;
    allChanges.push(changePercent);
    const tier = entity.classification ?? "Unclassified";
    const list = changesByTier.get(tier) ?? [];
    list.push(changePercent);
    changesByTier.set(tier, list);
  }

  const average = (values: number[]): number | null =>
    values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;

  return {
    overall: average(allChanges),
    byTier: [...changesByTier.entries()].map(([tier, values]) => ({
      tier,
      growthPercent: average(values),
      sampleSize: values.length,
    })),
  };
}

async function computeCustomerSatisfaction(
  entityWhere: Prisma.BusinessEntityWhereInput | undefined
): Promise<{ overall: number | null; byTier: { tier: string; satisfaction: number | null; sampleSize: number }[] }> {
  const entities = await prisma.businessEntity.findMany({
    where: entityWhere,
    select: { classification: true, satisfactionScore: true },
  });

  const scoresByTier = new Map<string, number[]>();
  const allScores: number[] = [];
  for (const entity of entities) {
    if (entity.satisfactionScore === null || entity.satisfactionScore === undefined) continue;
    allScores.push(entity.satisfactionScore);
    const tier = entity.classification ?? "Unclassified";
    const list = scoresByTier.get(tier) ?? [];
    list.push(entity.satisfactionScore);
    scoresByTier.set(tier, list);
  }

  const average = (values: number[]): number | null =>
    values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length;

  return {
    overall: average(allScores),
    byTier: [...scoresByTier.entries()].map(([tier, values]) => ({
      tier,
      satisfaction: average(values),
      sampleSize: values.length,
    })),
  };
}

router.get(
  "/growth-satisfaction",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const scopedEntityIds = isUnscopedDashboardRole(user.role) ? null : await memberEntityIds(user.id);
    const entityWhere: Prisma.BusinessEntityWhereInput | undefined =
      scopedEntityIds === null ? undefined : { id: { in: scopedEntityIds } };

    const [growth, satisfaction] = await Promise.all([
      computeCustomerGrowth(entityWhere),
      computeCustomerSatisfaction(entityWhere),
    ]);
    res.json({ growth, satisfaction, windowDays: GROWTH_WINDOW_DAYS });
  })
);

router.get(
  "/tier1-cards",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const scopedEntityIds = isUnscopedDashboardRole(user.role) ? null : await memberEntityIds(user.id);
    const now = new Date();

    const entities = await prisma.businessEntity.findMany({
      where: {
        classification: "Tier 1",
        ...(scopedEntityIds === null ? {} : { id: { in: scopedEntityIds } }),
      },
      orderBy: { name: "asc" },
    });

    const cards = await Promise.all(
      entities.map(async (entity) => {
        const [upcomingMeeting, openTaskCount] = await Promise.all([
          prisma.communication.findFirst({
            where: { businessEntityId: entity.id, status: CommunicationStatus.SCHEDULED, scheduledAt: { gte: now } },
            orderBy: { scheduledAt: "asc" },
            select: { id: true, type: true, scheduledAt: true },
          }),
          prisma.task.count({ where: { businessEntityId: entity.id, status: { in: ["OPEN", "IN_PROGRESS"] } } }),
        ]);
        return { entity, upcomingMeeting, openTaskCount };
      })
    );

    res.json(cards);
  })
);

router.get(
  "/summary",
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const now = new Date();

    const activityTakeRaw = Number(req.query.activityTake);
    const activityTake =
      Number.isFinite(activityTakeRaw) && activityTakeRaw > 0
        ? Math.min(Math.floor(activityTakeRaw), 50)
        : 10;

    const scopedEntityIds = isUnscopedDashboardRole(user.role) ? null : await memberEntityIds(user.id);

    const entityWhere: Prisma.BusinessEntityWhereInput | undefined =
      scopedEntityIds === null ? undefined : { id: { in: scopedEntityIds } };

    // Communications for a member: participant OR linked to one of their entities.
    const communicationWhere: Prisma.CommunicationWhereInput =
      scopedEntityIds === null
        ? { isAdHoc: false }
        : {
            isAdHoc: false,
            OR: [
              { participants: { some: { id: user.id } } },
              ...(scopedEntityIds.length > 0
                ? [{ businessEntityId: { in: scopedEntityIds } }]
                : []),
            ],
          };

    const auditWhere: Prisma.BusinessEntityAuditWhereInput =
      scopedEntityIds === null ? {} : { businessEntityId: { in: scopedEntityIds } };

    await ensureOverdueMeetingFollowUps();

    const [
      groupCount,
      entityCountByTypeAndClassification,
      tierCount,
      entityTotalCount,
      communicationTotalCount,
      upcomingScheduled,
      startedScheduled,
      entitiesForIncomplete,
      recentAudits,
    ] = await Promise.all([
      prisma.group.count(),
      prisma.businessEntity.groupBy({
        by: ["type", "classification"],
        _count: { _all: true },
        where: entityWhere,
      }),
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

    const stillInProgress = startedScheduled.filter(
      (c) => !isMeetingPastEnd(c.scheduledAt, c.durationMinutes, now)
    );
    const overdueCommunications = startedScheduled.filter((c) =>
      isMeetingPastEnd(c.scheduledAt, c.durationMinutes, now)
    );
    const upcomingCommunications = [...stillInProgress, ...upcomingScheduled].sort(
      (a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime()
    );

    const typeTotals = new Map<string, number>();
    for (const row of entityCountByTypeAndClassification) {
      typeTotals.set(row.type, (typeTotals.get(row.type) ?? 0) + row._count._all);
    }

    res.json({
      groupCount,
      businessEntitiesByType: [...typeTotals.entries()].map(([type, count]) => ({
        type,
        count,
      })),
      businessEntitiesByClassification: entityCountByTypeAndClassification.map((row) => ({
        type: row.type,
        classification: row.classification,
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
