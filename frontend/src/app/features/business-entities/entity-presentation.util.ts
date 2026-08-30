import { BusinessEntityType } from '../../core/models/business-entity.model';
import { ENTITY_TYPE_SWATCH } from '../../core/constants/colors.constants';

export interface EntityRowStyle {
  bg: string;
  color: string;
  icon: string;
}

/** i18n keys under presentation.entityType — display with `| translate`. */
const TYPE_LABELS: Record<BusinessEntityType, string> = {
  PARTNER: 'presentation.entityType.PARTNER',
  CLIENT: 'presentation.entityType.CLIENT',
  END_USER: 'presentation.entityType.END_USER',
};

/** Avatar look per business entity type, shared by the list rows and the detail header. */
const TYPE_ROW_STYLES: Record<BusinessEntityType, EntityRowStyle> = {
  PARTNER: { ...ENTITY_TYPE_SWATCH['PARTNER'], icon: 'pi-briefcase' },
  CLIENT: { ...ENTITY_TYPE_SWATCH['CLIENT'], icon: 'pi-building' },
  END_USER: { ...ENTITY_TYPE_SWATCH['END_USER'], icon: 'pi-user' },
};

export function typeLabel(type: BusinessEntityType): string {
  return TYPE_LABELS[type] ?? type;
}

/** i18n keys under presentation.tier — display with `| translate`. Unknown/em-dash values pass through unchanged. */
const TIER_LABELS: Record<string, string> = {
  'Tier 1': 'presentation.tier.tier1',
  'Tier 2': 'presentation.tier.tier2',
  'Tier 3': 'presentation.tier.tier3',
};

/** Callers are responsible for handling the null/unset case (e.g. `common.emDash`). */
export function classificationLabel(classification: string): string {
  return TIER_LABELS[classification] ?? classification;
}

export function classificationBadgeClass(classification: string): string {
  if (classification === 'Tier 1') return 'badge--tier-1';
  if (classification === 'Tier 2') return 'badge--tier-2';
  if (classification === 'Tier 3') return 'badge--tier-3';
  return '';
}

export function rowStyleFor(type: BusinessEntityType): EntityRowStyle {
  return TYPE_ROW_STYLES[type] ?? TYPE_ROW_STYLES.END_USER;
}

/** Maps the English metric labels the backend sends (dashboard "missing fields" list) to `presentation.fieldLabels.*` i18n keys. */
const BACKEND_FIELD_LABEL_KEYS: Record<string, string> = {
  'Total Revenue': 'presentation.fieldLabels.totalRevenue',
  'Successful Opportunity Rate': 'presentation.fieldLabels.successfulOpportunityRate',
  'Partnership Duration': 'presentation.fieldLabels.partnershipDurationMonths',
  'Strategic Alignment': 'presentation.fieldLabels.strategicAlignment',
  'Customer Budget Size': 'presentation.fieldLabels.customerBudgetSize',
  Points: 'presentation.fieldLabels.points',
};

/** Unknown labels pass through unchanged so a backend/frontend drift never hides data. */
export function fieldLabelKeyFor(backendLabel: string): string {
  return BACKEND_FIELD_LABEL_KEYS[backendLabel] ?? backendLabel;
}
