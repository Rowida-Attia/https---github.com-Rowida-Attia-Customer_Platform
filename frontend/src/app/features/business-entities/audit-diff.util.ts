import { TranslateService } from '@ngx-translate/core';
import { BusinessEntityAudit } from '../../core/models/business-entity.model';
import { classificationLabel } from './entity-presentation.util';
import { previousSnapshot } from '../../core/utils/audit-summary.util';
import { formatSarCompact } from './profile-briefing.util';

export interface AuditDiffRow {
  id: string;
  action: string;
  /** i18n key for the field / component label */
  fieldLabelKey: string;
  /** Optional params for the field label (e.g. attendee/product name) */
  fieldLabelParams?: Record<string, string>;
  previousDisplay: string;
  updatedDisplay: string;
  changedBy: string;
  when: string;
}

type BeforeAfter = { before?: unknown; after?: unknown; from?: unknown; to?: unknown };

const ENTITY_FIELD_LABELS: Record<string, string> = {
  name: 'presentation.fieldLabels.name',
  type: 'presentation.fieldLabels.type',
  email: 'presentation.fieldLabels.email',
  phone: 'presentation.fieldLabels.phone',
  totalRevenue: 'presentation.fieldLabels.totalRevenue',
  successfulOpportunityRate: 'presentation.fieldLabels.successfulOpportunityRate',
  partnershipDurationMonths: 'presentation.fieldLabels.partnershipDurationMonths',
  strategicAlignment: 'presentation.fieldLabels.strategicAlignment',
  customerBudgetSize: 'presentation.fieldLabels.customerBudgetSize',
  points: 'presentation.fieldLabels.points',
  classification: 'presentation.fieldLabels.classification',
  satisfactionScore: 'presentation.fieldLabels.satisfactionScore',
  accountOwnerId: 'presentation.fieldLabels.accountOwner',
  data: 'presentation.fieldLabels.maintainedData',
};

const BRIEF_FIELD_LABELS: Record<string, string> = {
  verdictEn: 'presentation.fieldLabels.verdict',
  verdictAr: 'presentation.fieldLabels.verdict',
  achievementsEn: 'presentation.fieldLabels.achievements',
  achievementsAr: 'presentation.fieldLabels.achievements',
  challengesEn: 'presentation.fieldLabels.challenges',
  challengesAr: 'presentation.fieldLabels.challenges',
  growthEn: 'presentation.fieldLabels.growth',
  growthAr: 'presentation.fieldLabels.growth',
  experienceEn: 'presentation.fieldLabels.experience',
  experienceAr: 'presentation.fieldLabels.experience',
  cadenceEn: 'presentation.fieldLabels.cadence',
  cadenceAr: 'presentation.fieldLabels.cadence',
  engagementEn: 'presentation.fieldLabels.engagement',
  engagementAr: 'presentation.fieldLabels.engagement',
  nextStepEn: 'presentation.fieldLabels.nextStep',
  nextStepAr: 'presentation.fieldLabels.nextStep',
  healthOverride: 'presentation.fieldLabels.healthOverride',
  healthOverrideReason: 'presentation.fieldLabels.healthOverrideReason',
  yoyProgressOverride: 'presentation.fieldLabels.yoyProgressOverride',
};

const REVENUE_FIELD_LABELS: Record<string, string> = {
  ytdYear: 'presentation.fieldLabels.ytdYear',
  ytdAmount: 'presentation.fieldLabels.ytdAmount',
  priorYear: 'presentation.fieldLabels.priorYear',
  priorYearAmount: 'presentation.fieldLabels.priorYearAmount',
};

const ATTENDEE_FIELD_LABELS: Record<string, string> = {
  name: 'presentation.fieldLabels.name',
  position: 'presentation.fieldLabels.position',
  email: 'presentation.fieldLabels.email',
  phone: 'presentation.fieldLabels.phone',
};

const PRODUCT_FIELD_LABELS: Record<string, string> = {
  status: 'presentation.fieldLabels.productStatus',
  notes: 'presentation.fieldLabels.productNotes',
};

function parse(changesJson: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(changesJson);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function pairValues(pair: BeforeAfter): { before: unknown; after: unknown } {
  return {
    before: pair.before !== undefined ? pair.before : pair.from,
    after: pair.after !== undefined ? pair.after : pair.to,
  };
}

function isBeforeAfter(value: unknown): value is BeforeAfter {
  if (!value || typeof value !== 'object') return false;
  const obj = value as BeforeAfter;
  return (
    ('before' in obj && 'after' in obj) ||
    ('from' in obj && 'to' in obj)
  );
}

function stripMarkup(text: string): string {
  return text
    .replace(/\[(\/?)(b|color(?:=[^\]]+)?)\]/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(text: string, max = 120): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function formatRawValue(
  key: string,
  value: unknown,
  translate: TranslateService,
): string {
  if (value === null || value === undefined || value === '') {
    return translate.instant('common.emDash');
  }

  if (key === 'classification' && typeof value === 'string') {
    return translate.instant(classificationLabel(value));
  }

  if (key === 'type' && typeof value === 'string') {
    return translate.instant(`presentation.entityType.${value}`);
  }

  if (key === 'healthOverride' && typeof value === 'string') {
    return translate.instant(`presentation.health.${value}`);
  }

  if (key === 'status' && typeof value === 'string') {
    const productKey = `presentation.productStatus.${value}`;
    const translated = translate.instant(productKey);
    return translated === productKey ? value : translated;
  }

  if (
    (key === 'totalRevenue' ||
      key === 'customerBudgetSize' ||
      key === 'ytdAmount' ||
      key === 'priorYearAmount') &&
    typeof value === 'number'
  ) {
    return translate.instant('presentation.relative.sar', { value: formatSarCompact(value) });
  }

  if (key === 'successfulOpportunityRate' && typeof value === 'number') {
    return `${value}%`;
  }

  if (typeof value === 'string') {
    const plain = stripMarkup(value);
    return plain ? truncate(plain) : translate.instant('common.emDash');
  }

  if (typeof value === 'object') {
    try {
      return truncate(JSON.stringify(value));
    } catch {
      return translate.instant('common.emDash');
    }
  }

  return `${value}`;
}

function pushFieldRows(
  rows: AuditDiffRow[],
  audit: BusinessEntityAudit,
  fields: Record<string, BeforeAfter>,
  labelMap: Record<string, string>,
  fieldLabelParams?: Record<string, string>,
  translate?: TranslateService,
): void {
  for (const [key, pair] of Object.entries(fields)) {
    const { before, after } = pairValues(pair);
    rows.push({
      id: `${audit.id}:${key}`,
      action: audit.action,
      fieldLabelKey: labelMap[key] ?? `presentation.fieldLabels.${key}`,
      fieldLabelParams,
      previousDisplay: translate
        ? formatRawValue(key, before, translate)
        : `${before ?? '—'}`,
      updatedDisplay: translate
        ? formatRawValue(key, after, translate)
        : `${after ?? '—'}`,
      changedBy: audit.changedBy?.name ?? '—',
      when: audit.timestamp,
    });
  }
}

/**
 * Expand audits into one row per changed field with Previous / Updated values.
 * Supports new `{ fields: { key: { before, after } } }` payloads and reconstructs
 * diffs from legacy snapshot audits via the previous snapshot.
 */
export function buildAuditDiffRows(
  audits: BusinessEntityAudit[],
  translate: TranslateService,
): AuditDiffRow[] {
  const rows: AuditDiffRow[] = [];
  const dash = translate.instant('common.emDash');

  for (const audit of audits) {
    const changes = parse(audit.changesJson);
    if (!changes) {
      rows.push({
        id: audit.id,
        action: audit.action,
        fieldLabelKey: 'audit.updatedDetails',
        previousDisplay: dash,
        updatedDisplay: dash,
        changedBy: audit.changedBy?.name ?? '—',
        when: audit.timestamp,
      });
      continue;
    }

    // Explicit entity field diffs
    if (changes['fields'] && typeof changes['fields'] === 'object') {
      pushFieldRows(
        rows,
        audit,
        changes['fields'] as Record<string, BeforeAfter>,
        ENTITY_FIELD_LABELS,
        undefined,
        translate,
      );
    }

    // Brief / health
    if (changes['brief'] && typeof changes['brief'] === 'object') {
      const brief = changes['brief'] as { fields?: Record<string, BeforeAfter> };
      if (brief.fields) {
        pushFieldRows(rows, audit, brief.fields, BRIEF_FIELD_LABELS, undefined, translate);
      }
    }

    // Revenue
    if (changes['revenue'] && typeof changes['revenue'] === 'object') {
      const revenue = changes['revenue'] as { fields?: Record<string, BeforeAfter> };
      if (revenue.fields) {
        pushFieldRows(rows, audit, revenue.fields, REVENUE_FIELD_LABELS, undefined, translate);
      }
    }

    // Product basket
    if (changes['product'] && typeof changes['product'] === 'object') {
      const product = changes['product'] as {
        name?: string;
        fields?: Record<string, BeforeAfter>;
      };
      const params = { name: product.name ?? translate.instant('audit.aProduct') };
      if (product.fields && Object.keys(product.fields).length > 0) {
        pushFieldRows(rows, audit, product.fields, PRODUCT_FIELD_LABELS, params, translate);
      } else {
        rows.push({
          id: `${audit.id}:product`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.product',
          fieldLabelParams: params,
          previousDisplay: audit.action === 'CREATE' ? dash : params.name,
          updatedDisplay: audit.action === 'DELETE' ? dash : params.name,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
    }

    // Attendee
    if (changes['attendee'] && typeof changes['attendee'] === 'object') {
      const attendee = changes['attendee'] as {
        name?: string;
        fields?: Record<string, BeforeAfter>;
        [key: string]: unknown;
      };
      const name = attendee.name ?? translate.instant('audit.anAttendee');
      const params = { name };

      if (attendee.fields && Object.keys(attendee.fields).length > 0) {
        pushFieldRows(rows, audit, attendee.fields, ATTENDEE_FIELD_LABELS, params, translate);
      } else if (audit.action === 'CREATE') {
        rows.push({
          id: `${audit.id}:attendee`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.attendee',
          fieldLabelParams: params,
          previousDisplay: dash,
          updatedDisplay: name,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      } else if (audit.action === 'DELETE') {
        rows.push({
          id: `${audit.id}:attendee`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.attendee',
          fieldLabelParams: params,
          previousDisplay: name,
          updatedDisplay: dash,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      } else {
        // Legacy attendee update snapshot — show name as the change target
        rows.push({
          id: `${audit.id}:attendee`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.attendee',
          fieldLabelParams: params,
          previousDisplay: dash,
          updatedDisplay: name,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
    }

    // Groups
    if (changes['groups'] && typeof changes['groups'] === 'object') {
      const groups = changes['groups'] as {
        added?: { name?: string }[];
        removed?: { name?: string }[];
      };
      for (const g of groups.added ?? []) {
        rows.push({
          id: `${audit.id}:group-add-${g.name}`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.group',
          fieldLabelParams: { name: g.name ?? '—' },
          previousDisplay: dash,
          updatedDisplay: g.name ?? dash,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
      for (const g of groups.removed ?? []) {
        rows.push({
          id: `${audit.id}:group-rm-${g.name}`,
          action: audit.action,
          fieldLabelKey: 'presentation.fieldLabels.group',
          fieldLabelParams: { name: g.name ?? '—' },
          previousDisplay: g.name ?? dash,
          updatedDisplay: dash,
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
    }

    // Classification as { from, to } without wrapping fields
    const classificationChange = changes['classification'];
    if (isBeforeAfter(classificationChange) && !changes['fields']) {
      const { before, after } = pairValues(classificationChange);
      rows.push({
        id: `${audit.id}:classification`,
        action: audit.action,
        fieldLabelKey: ENTITY_FIELD_LABELS['classification'],
        previousDisplay: formatRawValue('classification', before, translate),
        updatedDisplay: formatRawValue('classification', after, translate),
        changedBy: audit.changedBy?.name ?? '—',
        when: audit.timestamp,
      });
    }

    // Points as { from, to } (weighted scoring) without wrapping fields
    const pointsChange = changes['points'];
    if (isBeforeAfter(pointsChange) && !changes['fields']) {
      const { before, after } = pairValues(pointsChange);
      rows.push({
        id: `${audit.id}:points`,
        action: audit.action,
        fieldLabelKey: ENTITY_FIELD_LABELS['points'],
        previousDisplay: formatRawValue('points', before, translate),
        updatedDisplay: formatRawValue('points', after, translate),
        changedBy: audit.changedBy?.name ?? '—',
        when: audit.timestamp,
      });
    }

    // CREATE entity — show initial field values as Updated
    if (
      audit.action === 'CREATE' &&
      !changes['attendee'] &&
      !changes['brief'] &&
      !changes['revenue'] &&
      !changes['product'] &&
      !changes['fields']
    ) {
      const beforeCount = rows.length;
      for (const [key, labelKey] of Object.entries(ENTITY_FIELD_LABELS)) {
        if (!(key in changes)) continue;
        rows.push({
          id: `${audit.id}:${key}`,
          action: audit.action,
          fieldLabelKey: labelKey,
          previousDisplay: dash,
          updatedDisplay: formatRawValue(key, changes[key], translate),
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
      if (rows.length === beforeCount) {
        rows.push({
          id: audit.id,
          action: audit.action,
          fieldLabelKey: 'audit.createdEntity',
          previousDisplay: dash,
          updatedDisplay: translate.instant('audit.createdEntity'),
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
    }

    // Legacy UPDATE snapshot — reconstruct via previousSnapshot
    const alreadyHandled =
      changes['fields'] ||
      changes['brief'] ||
      changes['revenue'] ||
      changes['product'] ||
      changes['attendee'] ||
      changes['groups'] ||
      isBeforeAfter(classificationChange) ||
      isBeforeAfter(pointsChange) ||
      audit.action === 'CREATE';

    if (!alreadyHandled && audit.action === 'UPDATE') {
      const previous = previousSnapshot(audit, audits);
      const before = previous ? parse(previous.changesJson) : null;
      let added = 0;
      for (const [key, labelKey] of Object.entries(ENTITY_FIELD_LABELS)) {
        if (!(key in changes)) continue;
        const afterVal = changes[key];
        const beforeVal = before && key in before ? before[key] : undefined;
        if (before && JSON.stringify(afterVal) === JSON.stringify(beforeVal)) continue;
        rows.push({
          id: `${audit.id}:${key}`,
          action: audit.action,
          fieldLabelKey: labelKey,
          previousDisplay: before
            ? formatRawValue(key, beforeVal, translate)
            : dash,
          updatedDisplay: formatRawValue(key, afterVal, translate),
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
        added += 1;
      }
      if (added === 0) {
        rows.push({
          id: audit.id,
          action: audit.action,
          fieldLabelKey: 'audit.updatedDetails',
          previousDisplay: dash,
          updatedDisplay: translate.instant('audit.updatedDetails'),
          changedBy: audit.changedBy?.name ?? '—',
          when: audit.timestamp,
        });
      }
    }
  }

  return rows;
}

/** Component history keys used by per-section history toggles. */
export type ComponentHistoryKey =
  | 'healthOverride'
  | 'ytdAmount'
  | 'priorYearAmount'
  | 'product'
  | 'verdictEn'
  | 'verdictAr'
  | 'achievementsEn'
  | 'achievementsAr'
  | 'challengesEn'
  | 'challengesAr'
  | 'growthEn'
  | 'growthAr'
  | 'experienceEn'
  | 'experienceAr'
  | 'cadenceEn'
  | 'cadenceAr'
  | 'engagementEn'
  | 'engagementAr';

export interface ComponentHistoryEntry {
  value: unknown;
  previousValue?: unknown;
  changedBy: string;
  timestamp: string;
  isInitial: boolean;
}

/**
 * Build a timeline for a briefing/revenue/product component from audit payloads.
 */
export function buildComponentHistoryEntries(
  key: ComponentHistoryKey,
  audits: BusinessEntityAudit[],
): ComponentHistoryEntry[] {
  const chronological = [...audits].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
  );

  const entries: ComponentHistoryEntry[] = [];
  let previousValue: unknown;
  let hasPrevious = false;

  for (const audit of chronological) {
    const changes = parse(audit.changesJson);
    if (!changes) continue;

    let pair: BeforeAfter | null = null;

    if (key === 'product' && changes['product'] && typeof changes['product'] === 'object') {
      const product = changes['product'] as {
        name?: string;
        fields?: { status?: BeforeAfter };
      };
      const statusPair = product.fields?.status;
      if (statusPair) {
        pair = statusPair;
      } else if (product.name) {
        pair = {
          before: hasPrevious ? previousValue : null,
          after: audit.action === 'DELETE' ? null : product.name,
        };
      }
    } else if (
      (key === 'ytdAmount' || key === 'priorYearAmount') &&
      changes['revenue'] &&
      typeof changes['revenue'] === 'object'
    ) {
      const revenue = changes['revenue'] as { fields?: Record<string, BeforeAfter> };
      pair = revenue.fields?.[key] ?? null;
    } else if (changes['brief'] && typeof changes['brief'] === 'object') {
      const brief = changes['brief'] as { fields?: Record<string, BeforeAfter> };
      pair = brief.fields?.[key] ?? null;
    }

    if (!pair) continue;
    const { before, after } = pairValues(pair);
    if (hasPrevious && JSON.stringify(after) === JSON.stringify(previousValue)) continue;

    entries.push({
      value: after,
      previousValue: before,
      changedBy: audit.changedBy?.name ?? 'common.unknown',
      timestamp: audit.timestamp,
      isInitial: !hasPrevious,
    });
    previousValue = after;
    hasPrevious = true;
  }

  return entries;
}
