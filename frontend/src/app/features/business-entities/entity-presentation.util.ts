import { BusinessEntityType } from '../../core/models/business-entity.model';
import { ENTITY_TYPE_SWATCH } from '../../core/utils/brand-colors.util';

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
  PARTNER: { ...ENTITY_TYPE_SWATCH['PARTNER'], icon: 'pi-briefcase' },
  CLIENT: { ...ENTITY_TYPE_SWATCH['CLIENT'], icon: 'pi-building' },
  END_USER: { ...ENTITY_TYPE_SWATCH['END_USER'], icon: 'pi-user' },
};

export function typeLabel(type: BusinessEntityType): string {
  return TYPE_LABELS[type] ?? type;
}

export function rowStyleFor(type: BusinessEntityType): EntityRowStyle {
  return TYPE_ROW_STYLES[type] ?? TYPE_ROW_STYLES.END_USER;
}
