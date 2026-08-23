import { BusinessEntityType } from './business-entity.model';

export interface ScoringCriterion {
  id: string;
  key: string;
  entityType: BusinessEntityType;
  label: string;
  weight: number;
  maxValue: number;
  unit?: string | null;
  description?: string | null;
  highThreshold?: number | null;
  mediumThreshold?: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScoringCriteriaResponse {
  criteria: ScoringCriterion[];
  activeWeightTotal: number;
  metricKeys: string[];
  sensitiveCounts?: Record<string, number>;
}

export type ScoringCriterionPayload = {
  key: string;
  entityType: BusinessEntityType;
  label: string;
  weight: number;
  maxValue: number;
  unit?: string | null;
  description?: string | null;
  highThreshold?: number | null;
  mediumThreshold?: number | null;
  isActive?: boolean;
};

export type ScoringCriterionUpdate = Partial<{
  label: string;
  weight: number;
  maxValue: number;
  unit: string | null;
  description: string | null;
  highThreshold: number | null;
  mediumThreshold: number | null;
  isActive: boolean;
}>;
