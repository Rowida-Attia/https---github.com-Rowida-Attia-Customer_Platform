import { Router } from "express";
import { CommunicationStatus } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { asyncHandler } from "../../middleware/asyncHandler";
import { authenticate } from "../../middleware/auth";

const router = Router();

router.use(authenticate);

router.get(
  "/summary",
  asyncHandler(async (_req, res) => {
    const [groupCount, entityCountByType, tierCount, upcomingCommunications, recentAudits] =
      await Promise.all([
        prisma.group.count(),
        prisma.businessEntity.groupBy({ by: ["type"], _count: { _all: true } }),
        prisma.tier.count(),
        prisma.communication.findMany({
          // Scheduled alone let elapsed meetings sit under "upcoming" forever; the
          // dashboard surfaces those separately as overdue.
          where: { status: CommunicationStatus.SCHEDULED, scheduledAt: { gte: new Date() } },
          include: { participants: { select: { id: true, name: true } } },
          orderBy: { scheduledAt: "asc" },
          take: 5,
        }),
        prisma.businessEntityAudit.findMany({
          include: {
            changedBy: { select: { id: true, name: true } },
            businessEntity: { select: { id: true, name: true } },
          },
          orderBy: { timestamp: "desc" },
          take: 10,
        }),
      ]);

    res.json({
      groupCount,
      businessEntitiesByType: entityCountByType.map((row) => ({
        type: row.type,
        count: row._count._all,
      })),
      tierCount,
      upcomingCommunications,
      recentAudits,
    });
  })
);

export default router;
