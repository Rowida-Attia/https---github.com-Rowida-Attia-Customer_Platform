export type BusinessEntityType = 'PARTNER' | 'CLIENT' | 'END_USER';

/** Rating scale reserved for future categorical fields. */
export type EntityRating = 'High' | 'Medium' | 'Low';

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
  satisfactionScore?: number | null;

  // Type-specific fields shown on the Customers list — only the subset
  // relevant to the entity's type is displayed (see entity-fields.util.ts).
  // Partner only:
  numberOfProductsInvolved?: number | null;
  growthOpportunities?: number | null;
  // End User only:
  annualRenewalRate?: number | null;
  paymentCommitment?: number | null;
  productPortfolio?: number | null;

  logoUrl?: string | null;
  accountOwnerId?: string | null;
  accountOwner?: { id: string; name: string } | null;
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
  satisfactionScore?: number | null;
  numberOfProductsInvolved?: number | null;
  growthOpportunities?: number | null;
  annualRenewalRate?: number | null;
  paymentCommitment?: number | null;
  productPortfolio?: number | null;
  accountOwnerId?: string | null;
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

const WEIGHT_TOTAL_EPSILON = 0.001;
const WEIGHTABLE_METRIC_KEYS = [
  'totalRevenue',
  'successfulOpportunityRate',
  'partnershipDurationMonths',
  'strategicAlignment',
  'customerBudgetSize',
  'numberOfProductsInvolved',
  'growthOpportunities',
  'annualRenewalRate',
  'paymentCommitment',
  'productPortfolio',
] as const;

export type WeightableMetricKey = (typeof WEIGHTABLE_METRIC_KEYS)[number];

export interface WeightedPointsCriterion {
  key: string;
  weight: number;
  maxValue: number;
  isActive?: boolean;
  entityType?: BusinessEntityType;
}

/**
 * Mirrors backend computeWeightedPoints: once active criteria weights sum to
 * 100, Points is derived from the weighted metrics. Returns null otherwise.
 */
export function computeWeightedPoints(
  entity: Partial<Record<WeightableMetricKey, number | null | undefined>> & {
    type?: BusinessEntityType | null;
  },
  criteria: WeightedPointsCriterion[],
): number | null {
  const type = entity.type;
  const active = criteria.filter(
    (c) => c.isActive !== false && (c.entityType == null || c.entityType === type),
  );
  if (active.length === 0) return null;

  const weightTotal = active.reduce((sum, c) => sum + c.weight, 0);
  if (Math.abs(weightTotal - 100) > WEIGHT_TOTAL_EPSILON) return null;

  let score = 0;
  for (const criterion of active) {
    if (!(WEIGHTABLE_METRIC_KEYS as readonly string[]).includes(criterion.key)) continue;
    const raw = entity[criterion.key as WeightableMetricKey];
    if (raw === null || raw === undefined || criterion.maxValue <= 0) continue;
    const normalized = Math.max(0, Math.min(1, raw / criterion.maxValue));
    score += normalized * 100 * (criterion.weight / 100);
  }
  return Math.round(score);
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

// --- Executive Briefing -----------------------------------------------------
// docs/design/customer-profile-executive-briefing.md

export type RelationshipHealth = 'GROWING' | 'STABLE' | 'AT_RISK';
export type EntityProductStatus = 'ACTIVE' | 'BLOCKED' | 'PLANNED';

export interface Product {
  id: string;
  nameEn: string;
  nameAr: string;
  code: string;
  active: boolean;
}

export interface EntityProduct {
  id: string;
  businessEntityId: string;
  productId: string;
  status: EntityProductStatus;
  notes?: string | null;
  updatedAt?: string;
  product: Product;
}

export interface EntityBrief {
  id?: string;
  businessEntityId: string;
  verdictEn?: string | null;
  verdictAr?: string | null;
  achievementsEn?: string | null;
  achievementsAr?: string | null;
  challengesEn?: string | null;
  challengesAr?: string | null;
  growthEn?: string | null;
  growthAr?: string | null;
  experienceEn?: string | null;
  experienceAr?: string | null;
  cadenceEn?: string | null;
  cadenceAr?: string | null;
  engagementEn?: string | null;
  engagementAr?: string | null;
  nextStepEn?: string | null;
  nextStepAr?: string | null;
  healthOverride?: RelationshipHealth | null;
  healthOverrideReason?: string | null;
  yoyProgressOverride?: number | null;
  reviewedAt?: string | null;
  updatedAt?: string | null;
  updatedBy?: { id: string; name: string } | null;
}

export type EntityBriefPayload = Omit<EntityBrief, 'id' | 'businessEntityId' | 'updatedAt' | 'updatedBy'>;

export interface RevenuePeriod {
  id: string;
  businessEntityId: string;
  year: number;
  amountSar: number;
  isYtd: boolean;
  asOf?: string | null;
  updatedAt?: string | null;
  updatedBy?: { id: string; name: string } | null;
}

export interface RevenuePayload {
  ytdYear: number;
  ytdAmount: number;
  priorYear: number;
  priorYearAmount: number;
}

/** Aggregate read for the whole profile: brief text + every computed signal. */
export interface BusinessEntityBriefing {
  brief: EntityBrief | null;
  accountOwner: { id: string; name: string } | null;
  health: RelationshipHealth;
  healthIsOverride: boolean;
  derivedHealth: RelationshipHealth;
  /** Owner-entered YoY progress %; not derived from revenue. */
  yoyProgress: number | null;
  revenue: {
    ytdAmount: number | null;
    ytdYear: number | null;
    priorYearAmount: number | null;
    priorYear: number | null;
    yoyPercent: number | null;
    asOf: string | null;
  };
  basket: {
    active: number;
    blocked: number;
    planned: number;
    products: EntityProduct[];
  };
  lastContact: { at: string; type: string; days: number | null } | null;
  nextTouch: { at: string; type: string } | null;
}
