import { BusinessEntityType } from '../../core/models/business-entity.model';

export interface EntityRowStyle {
  bg: string;
  color: string;
  icon: string;
}

const TYPE_LABELS: Record<BusinessEntityType, string> = {
  PARTNER: 'Partner',
  CLIENT: 'Client',
  END_USER: 'End User',
};

/** Avatar look per business entity type, shared by the list rows and the detail header. */
const TYPE_ROW_STYLES: Record<BusinessEntityType, EntityRowStyle> = {
  PARTNER: { bg: '#e0e7ff', color: '#4338ca', icon: 'pi-briefcase' },
  CLIENT: { bg: '#d1fae5', color: '#047857', icon: 'pi-building' },
  END_USER: { bg: '#fef3c7', color: '#b45309', icon: 'pi-user' },
};

export function typeLabel(type: BusinessEntityType): string {
  return TYPE_LABELS[type] ?? type;
}

export function rowStyleFor(type: BusinessEntityType): EntityRowStyle {
  return TYPE_ROW_STYLES[type] ?? TYPE_ROW_STYLES.END_USER;
}
