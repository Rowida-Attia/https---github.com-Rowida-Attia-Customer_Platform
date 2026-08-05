import { BusinessEntity, BusinessEntityAudit } from './business-entity.model';
import { Communication } from './communication.model';
import { Task } from './task.model';

export interface SummaryCard {
  entity: BusinessEntity;
  upcomingMeeting: Communication | null;
  recentCommunications: (Communication & { minute?: { summary: string } | null })[];
  openTasks: Task[];
  recentAudits: BusinessEntityAudit[];
}

export interface Tier1Card {
  entity: BusinessEntity;
  upcomingMeeting: { id: string; type: string; scheduledAt: string } | null;
  openTaskCount: number;
}

export interface GrowthSatisfactionByTier {
  tier: string;
  growthPercent?: number | null;
  satisfaction?: number | null;
  sampleSize: number;
}

export interface GrowthSatisfactionSummary {
  growth: { overall: number | null; byTier: GrowthSatisfactionByTier[] };
  satisfaction: { overall: number | null; byTier: GrowthSatisfactionByTier[] };
  windowDays: number;
}
