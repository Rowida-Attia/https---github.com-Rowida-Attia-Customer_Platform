import { BusinessEntity, BusinessEntityType, EntityRating } from '../../core/models/business-entity.model';

/** How a metric's raw value should be turned into display text. */
export type MetricFormat = 'number' | 'percent' | 'alignment' | 'rating' | 'classification';

export interface EntityMetricColumn {
  /** Stable id for @for tracking — not shown to the user. */
  key: string;
  /** i18n key for the column header / card label. */
  headerKey: string;
  /** Optional i18n key for a longer tooltip shown on the table header. */
  titleKey?: string;
  format: MetricFormat;
  field: keyof BusinessEntity;
}

/**
 * Customer Segment shows a different set of metric columns depending on the
 * business entity type (Partner / Client / End User) — see the product spec
 * in docs or the original feature request. Some columns reuse the same
 * underlying data field across types (e.g. `totalRevenue` is labeled
 * "Financial Revenue" for Partner/End User and "Total Revenue" for Client)
 * because they represent the same concept, just named differently per type.
 */
const PARTNER_COLUMNS: EntityMetricColumn[] = [
  { key: 'financialRevenue', headerKey: 'entities.list.columns.financialRevenue', format: 'number', field: 'totalRevenue' },
  {
    key: 'numberOfProductsInvolved',
    headerKey: 'entities.list.columns.numberOfProductsInvolved',
    format: 'number',
    field: 'numberOfProductsInvolved',
  },
  {
    key: 'clientBusinessAlignment',
    headerKey: 'entities.list.columns.clientBusinessAlignment',
    format: 'alignment',
    field: 'strategicAlignment',
  },
  { key: 'duration', headerKey: 'entities.list.columns.duration', titleKey: 'entities.list.columnTitles.duration', format: 'number', field: 'partnershipDurationMonths' },
  {
    key: 'growthOpportunities',
    headerKey: 'entities.list.columns.growthOpportunities',
    format: 'number',
    field: 'growthOpportunities',
  },
  { key: 'score', headerKey: 'entities.list.columns.points', format: 'number', field: 'points' },
  { key: 'classification', headerKey: 'entities.list.columns.classification', format: 'classification', field: 'classification' },
];

const CLIENT_COLUMNS: EntityMetricColumn[] = [
  { key: 'revenue', headerKey: 'entities.list.columns.revenue', format: 'number', field: 'totalRevenue' },
  {
    key: 'opportunityRate',
    headerKey: 'entities.list.columns.opportunityRate',
    titleKey: 'entities.list.columnTitles.opportunityRate',
    format: 'percent',
    field: 'successfulOpportunityRate',
  },
  { key: 'duration', headerKey: 'entities.list.columns.duration', titleKey: 'entities.list.columnTitles.duration', format: 'number', field: 'partnershipDurationMonths' },
  {
    key: 'alignment',
    headerKey: 'entities.list.columns.alignment',
    titleKey: 'entities.list.columnTitles.alignment',
    format: 'alignment',
    field: 'strategicAlignment',
  },
  {
    key: 'clientBudgetSize',
    headerKey: 'entities.list.columns.clientBudgetSize',
    format: 'number',
    field: 'customerBudgetSize',
  },
  { key: 'score', headerKey: 'entities.list.columns.points', format: 'number', field: 'points' },
  { key: 'classification', headerKey: 'entities.list.columns.classification', format: 'classification', field: 'classification' },
];

const END_USER_COLUMNS: EntityMetricColumn[] = [
  { key: 'financialRevenue', headerKey: 'entities.list.columns.financialRevenue', format: 'number', field: 'totalRevenue' },
  {
    key: 'annualRenewalRate',
    headerKey: 'entities.list.columns.annualRenewalRate',
    format: 'percent',
    field: 'annualRenewalRate',
  },
  {
    key: 'paymentCommitment',
    headerKey: 'entities.list.columns.paymentCommitment',
    format: 'number',
    field: 'paymentCommitment',
  },
  {
    key: 'productPortfolio',
    headerKey: 'entities.list.columns.productPortfolio',
    format: 'number',
    field: 'productPortfolio',
  },
  { key: 'score', headerKey: 'entities.list.columns.points', format: 'number', field: 'points' },
  { key: 'classification', headerKey: 'entities.list.columns.classification', format: 'classification', field: 'classification' },
];

/** Metric columns for a specific type; falls back to the Client set for the "All Types" view. */
export function metricColumnsForType(type: BusinessEntityType | 'ALL'): EntityMetricColumn[] {
  switch (type) {
    case 'PARTNER':
      return PARTNER_COLUMNS;
    case 'END_USER':
      return END_USER_COLUMNS;
    default:
      return CLIENT_COLUMNS;
  }
}

/** i18n keys under presentation.rating — display with `| translate`. Unknown/em-dash values pass through unchanged. */
const RATING_LABELS: Record<string, string> = {
  High: 'presentation.rating.high',
  Medium: 'presentation.rating.medium',
  Low: 'presentation.rating.low',
};

export function ratingLabel(rating: EntityRating | string | null | undefined): string | null {
  if (!rating) return null;
  return RATING_LABELS[rating] ?? rating;
}

export function ratingBadgeClass(rating: EntityRating | string | null | undefined): string {
  switch (rating) {
    case 'High':
      return 'badge-success';
    case 'Medium':
      return 'badge-warning';
    case 'Low':
      return 'badge-danger';
    default:
      return 'badge';
  }
}
