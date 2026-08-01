import { BusinessEntityType } from './business-entity.model';
import { Communication } from './communication.model';

export interface DashboardSummary {
  groupCount: number;
  businessEntitiesByType: { type: BusinessEntityType; count: number }[];
  tierCount: number;
  upcomingCommunications: Communication[];
  recentAudits: {
    id: string;
    action: string;
    changesJson: string;
    timestamp: string;
    changedBy: { id: string; name: string };
    businessEntity: { id: string; name: string };
  }[];
}
