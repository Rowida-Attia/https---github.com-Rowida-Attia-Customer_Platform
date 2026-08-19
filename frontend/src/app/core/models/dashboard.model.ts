import { BusinessEntityType } from './business-entity.model';
import { Communication } from './communication.model';

export interface IncompleteEntitySummary {
  id: string;
  name: string;
  missing: string[];
}

export interface DashboardSummary {
  groupCount: number;
  businessEntitiesByType: { type: BusinessEntityType; count: number }[];
  businessEntitiesByClassification: {
    type: BusinessEntityType;
    classification: string | null;
    count: number;
  }[];
  tierCount: number;
  /** Entities in scope for this viewer (all for admin, group-scoped for members). */
  entityTotalCount: number;
  /** Communications in scope for this viewer. */
  communicationTotalCount: number;
  upcomingCommunications: Communication[];
  overdueCommunications: Communication[];
  incompleteEntities: IncompleteEntitySummary[];
  recentAudits: {
    id: string;
    action: string;
    changesJson: string;
    timestamp: string;
    changedBy: { id: string; name: string };
    businessEntity: { id: string; name: string };
  }[];
  activityTake: number;
  activityHasMore: boolean;
}
