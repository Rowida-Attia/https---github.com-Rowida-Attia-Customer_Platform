import { BusinessEntity, BusinessEntityAudit } from '../../core/models/business-entity.model';

export type HistoryFieldKey =
  | 'name'
  | 'totalRevenue'
  | 'successfulOpportunityRate'
  | 'partnershipDurationMonths'
  | 'strategicAlignment'
  | 'customerBudgetSize'
  | 'points'
  | 'classification';

// Fields that expose a clickable history arrow (Classification is derived, so excluded).
export const TRACKED_HISTORY_FIELDS: HistoryFieldKey[] = [
  'name',
  'totalRevenue',
  'successfulOpportunityRate',
  'partnershipDurationMonths',
  'strategicAlignment',
  'customerBudgetSize',
  'points',
];

export interface FieldHistoryEntry {
  value: unknown;
  changedBy: string;
  timestamp: string;
  isInitial: boolean;
}

/**
 * Reconstructs the "Initial value" / "Updated" timeline for a single field from the
 * entity's audit trail. Audits store the full field snapshot at each change (not
 * old/new pairs), so this walks them oldest-to-newest and only keeps points in time
 * where the field's value actually changed.
 */
export function buildFieldEntries(
  entity: BusinessEntity,
  field: HistoryFieldKey,
  audits: BusinessEntityAudit[]
): FieldHistoryEntry[] {
  const chronological = [...audits].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const entries: FieldHistoryEntry[] = [];
  let previousValue: unknown;
  let hasPrevious = false;

  for (const audit of chronological) {
    let changes: Record<string, unknown>;
    try {
      changes = JSON.parse(audit.changesJson);
    } catch {
      continue;
    }
    if (!(field in changes)) continue;

    const value = changes[field];
    if (hasPrevious && JSON.stringify(value) === JSON.stringify(previousValue)) continue;

    entries.push({
      value,
      changedBy: audit.changedBy?.name ?? 'common.unknown',
      timestamp: audit.timestamp,
      isInitial: !hasPrevious,
    });

    previousValue = value;
    hasPrevious = true;
  }

  // No audit trail at all (e.g. seeded data never edited through the app) — fall back to
  // the entity's current value so the first value is always visible in the popup.
  if (entries.length === 0) {
    entries.push({
      value: entity[field],
      changedBy: '—',
      timestamp: entity.createdAt ?? new Date().toISOString(),
      isInitial: true,
    });
  }

  return entries;
}

/** Number of distinct recorded values for a field (1 = initial value only, no real changes yet). */
export function fieldHistoryCount(
  entity: BusinessEntity,
  field: HistoryFieldKey,
  audits: BusinessEntityAudit[]
): number {
  return buildFieldEntries(entity, field, audits).length;
}

export function formatHistoryValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  return `${value}`;
}
