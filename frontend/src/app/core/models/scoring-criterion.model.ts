export interface ScoringCriterion {
  id: string;
  key: string;
  label: string;
  weight: number;
  maxValue: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ScoringCriteriaResponse {
  criteria: ScoringCriterion[];
  activeWeightTotal: number;
  metricKeys: string[];
}
