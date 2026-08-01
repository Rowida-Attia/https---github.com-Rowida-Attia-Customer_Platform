export interface Tier {
  id: string;
  name: string;
  level: number;
  description?: string | null;
  minScore?: number | null;
  maxScore?: number | null;
  createdAt?: string;
  updatedAt?: string;
}
