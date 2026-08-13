export interface Tier {
  id: string;
  name: string;
  level: number;
  description?: string | null;
  minScore?: number | null;
  maxScore?: number | null;
  /** When true, entities in this tier are shown to the CEO role. */
  visibleToCeo?: boolean;
  createdAt?: string;
  updatedAt?: string;
}
