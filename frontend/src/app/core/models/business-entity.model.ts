export type BusinessEntityType = 'PARTNER' | 'CLIENT' | 'END_USER';

export interface BusinessEntityAttendee {
  id: string;
  businessEntityId: string;
  name: string;
  position?: string | null;
  email?: string | null;
  phone?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type BusinessEntityAttendeePayload = Omit<
  BusinessEntityAttendee,
  'id' | 'businessEntityId' | 'createdAt' | 'updatedAt'
>;

export interface BusinessEntity {
  id: string;
  name: string;
  type: BusinessEntityType;
  data?: string | null;
  email?: string | null;
  phone?: string | null;
  groups: { id: string; name: string }[];
  attendees?: BusinessEntityAttendee[];
  createdAt?: string;
  updatedAt?: string;

  // Customer-related fields
  totalRevenue?: number | null;
  successfulOpportunityRate?: number | null;
  partnershipDurationMonths?: number | null;
  strategicAlignment?: number | null;
  customerBudgetSize?: number | null;
  points?: number | null;
  classification?: string | null;
}

export interface BusinessEntityEditPayload {
  name: string;
  type: BusinessEntityType;
  email?: string | null;
  phone?: string | null;
  totalRevenue?: number | null;
  successfulOpportunityRate?: number | null;
  partnershipDurationMonths?: number | null;
  strategicAlignment?: number | null;
  customerBudgetSize?: number | null;
  points?: number | null;
}

/** Tier threshold shape used for live classification previews. */
export interface ClassificationTierThreshold {
  name: string;
  minScore?: number | null;
  level?: number;
}

/**
 * Classification is derived from Points using live tier thresholds.
 * Falls back to Tier 3 when points are below every configured minScore.
 * When no thresholds are supplied, uses the seed defaults (75 / 50).
 */
export function calculateClassification(
  points: number | null | undefined,
  tiers: ClassificationTierThreshold[] = [],
): string | null {
  if (points === null || points === undefined) return null;

  const thresholds =
    tiers.length > 0
      ? tiers
      : [
          { name: 'Tier 1', minScore: 75 },
          { name: 'Tier 2', minScore: 50 },
        ];

  const sorted = [...thresholds]
    .filter((t) => t.minScore !== null && t.minScore !== undefined)
    .sort((a, b) => (b.minScore ?? 0) - (a.minScore ?? 0));

  for (const tier of sorted) {
    if (points >= tier.minScore!) return tier.name;
  }
  return 'Tier 3';
}

/** Human-readable hint for forms that show a live classification preview. */
export function classificationHint(tiers: ClassificationTierThreshold[]): string {
  const tier1Min = tiers.find((t) => t.level === 1)?.minScore ?? tiers.find((t) => t.name === 'Tier 1')?.minScore ?? 75;
  const tier2Min = tiers.find((t) => t.level === 2)?.minScore ?? tiers.find((t) => t.name === 'Tier 2')?.minScore ?? 50;
  return `Automatically calculated from Points: Tier 1 (${tier1Min}–100), Tier 2 (${tier2Min}–${tier1Min - 1}), Tier 3 (below ${tier2Min}).`;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE';

export interface BusinessEntityAudit {
  id: string;
  businessEntityId: string;
  action: AuditAction;
  changesJson: string;
  timestamp: string;
  changedBy: { id: string; name: string; email: string };
}
