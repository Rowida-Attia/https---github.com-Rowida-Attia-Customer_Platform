import { TranslateService } from '@ngx-translate/core';
import { classificationLabel } from '../../features/business-entities/entity-presentation.util';

export interface AuditLike {
  action: string;
  changesJson: string;
  timestamp: string;
}

/**
 * i18n result from summarizeAudit.
 * Pattern: templates/call sites resolve via translateAuditSummary(result, translate)
 * or `{{ result.key | translate: result.params }}` when there are no nested field/part keys.
 */
export interface AuditSummaryI18n {
  key: string;
  params?: Record<string, string>;
  /** presentation.fieldLabels.* keys joined into params.fields after translation */
  fieldLabelKeys?: string[];
  /** Nested summaries joined into params.parts after translation */
  parts?: AuditSummaryI18n[];
  /** presentation.tier.* keys (or literal em-dash) resolved into params.from/params.to after translation */
  classificationParams?: { from: string; to: string };
}

const FIELD_LABELS: Record<string, string> = {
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
  accountOwnerId: 'presentation.fieldLabels.accountOwner',
};

function parse(changesJson: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(changesJson);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function attendeeNameParam(changes: Record<string, unknown>): string {
  const attendee = changes['attendee'] as { name?: string } | undefined;
  return attendee?.name ? `“${attendee.name}”` : 'audit.anAttendee';
}

/** Resolve nested field/part keys, then translate the top-level key. */
export function translateAuditSummary(
  summary: AuditSummaryI18n,
  translate: TranslateService,
): string {
  const params: Record<string, string> = { ...(summary.params ?? {}) };
  if (summary.fieldLabelKeys?.length) {
    params['fields'] = summary.fieldLabelKeys.map((k) => translate.instant(k)).join(', ');
  }
  if (summary.parts?.length) {
    params['parts'] = summary.parts.map((p) => translateAuditSummary(p, translate)).join('; ');
  }
  if (summary.classificationParams) {
    params['from'] = translate.instant(classificationLabel(summary.classificationParams.from));
    params['to'] = translate.instant(classificationLabel(summary.classificationParams.to));
  }
  if (params['name'] === 'audit.anAttendee') {
    params['name'] = translate.instant('audit.anAttendee');
  }
  if (params['name'] === 'audit.aProduct') {
    params['name'] = translate.instant('audit.aProduct');
  }
  return translate.instant(summary.key, params);
}

/**
 * Audits record the whole field snapshot at each change rather than old/new pairs, so
 * naming the fields that actually moved needs the previous snapshot for the same entity.
 * Callers pass the audit list they already have; when the previous snapshot isn't in it
 * the summary degrades to audit.updatedDetails rather than claiming every field changed.
 */
export function summarizeAudit(audit: AuditLike, previous?: AuditLike | null): AuditSummaryI18n {
  const changes = parse(audit.changesJson);
  if (!changes) {
    return {
      key: audit.action === 'CREATE' ? 'audit.createdEntity' : 'audit.updatedDetails',
    };
  }

  if ('attendee' in changes) {
    const name = attendeeNameParam(changes);
    if (audit.action === 'CREATE') return { key: 'audit.addedAttendee', params: { name } };
    if (audit.action === 'DELETE') return { key: 'audit.removedAttendee', params: { name } };
    return { key: 'audit.updatedAttendee', params: { name } };
  }

  if ('brief' in changes) {
    const brief = changes['brief'] as { fields?: Record<string, unknown> };
    const keys = Object.keys(brief.fields ?? {});
    if (keys.some((k) => k.startsWith('health'))) {
      return { key: 'audit.updatedHealth' };
    }
    return { key: 'audit.updatedBrief' };
  }

  if ('revenue' in changes) {
    return { key: 'audit.updatedRevenue' };
  }

  if ('product' in changes) {
    const product = changes['product'] as { name?: string };
    const name = product.name ? `“${product.name}”` : 'audit.aProduct';
    if (audit.action === 'CREATE') return { key: 'audit.addedProduct', params: { name } };
    if (audit.action === 'DELETE') return { key: 'audit.removedProduct', params: { name } };
    return { key: 'audit.updatedProduct', params: { name } };
  }

  if ('groups' in changes) {
    const groups = changes['groups'] as {
      added?: { name?: string }[];
      removed?: { name?: string }[];
    };
    const added = (groups.added ?? []).map((g) => g.name).filter(Boolean) as string[];
    const removed = (groups.removed ?? []).map((g) => g.name).filter(Boolean) as string[];
    if (added.length && !removed.length) {
      return { key: 'audit.assignedToGroup', params: { names: added.join(', ') } };
    }
    if (removed.length && !added.length) {
      return { key: 'audit.unassignedFromGroup', params: { names: removed.join(', ') } };
    }
    if (added.length || removed.length) {
      const parts: AuditSummaryI18n[] = [];
      if (added.length) parts.push({ key: 'audit.addedGroupPart', params: { names: added.join(', ') } });
      if (removed.length) {
        parts.push({ key: 'audit.removedGroupPart', params: { names: removed.join(', ') } });
      }
      return { key: 'audit.updatedGroups', parts };
    }
  }

  const classificationChange = changes['classification'];
  if (
    classificationChange &&
    typeof classificationChange === 'object' &&
    classificationChange !== null &&
    ('from' in classificationChange || 'to' in classificationChange)
  ) {
    const from = (classificationChange as { from?: string | null }).from ?? '—';
    const to = (classificationChange as { to?: string | null }).to ?? '—';
    return { key: 'audit.classificationChanged', classificationParams: { from, to } };
  }

  if (audit.action === 'CREATE') return { key: 'audit.createdEntity' };
  if (audit.action === 'DELETE') return { key: 'audit.deletedEntity' };

  const keys = Object.keys(changes);
  if (keys.length === 1 && keys[0] === 'data') return { key: 'audit.updatedMaintainedData' };

  const before = previous ? parse(previous.changesJson) : null;
  if (before) {
    const moved = keys
      .filter((key) => key in FIELD_LABELS)
      .filter((key) => {
        const afterVal = changes[key];
        // Skip nested before/after wrappers and the `fields` meta key
        if (key === 'fields') return false;
        if (
          afterVal &&
          typeof afterVal === 'object' &&
          (('before' in afterVal && 'after' in afterVal) || ('from' in afterVal && 'to' in afterVal))
        ) {
          return true;
        }
        return JSON.stringify(afterVal) !== JSON.stringify(before[key]);
      })
      .map((key) => FIELD_LABELS[key]);
    if (moved.length > 0) return { key: 'audit.updatedFields', fieldLabelKeys: moved };
  }

  // New explicit fields map
  if (changes['fields'] && typeof changes['fields'] === 'object') {
    const fieldKeys = Object.keys(changes['fields'] as object)
      .filter((key) => key in FIELD_LABELS)
      .map((key) => FIELD_LABELS[key]);
    if (fieldKeys.length > 0) return { key: 'audit.updatedFields', fieldLabelKeys: fieldKeys };
  }

  return { key: 'audit.updatedDetails' };
}

/** The newest audit older than `audit` that carries an entity field snapshot to diff against. */
export function previousSnapshot<T extends AuditLike>(audit: T, all: T[]): T | null {
  const time = new Date(audit.timestamp).getTime();
  const older = all
    .filter((other) => other !== audit && new Date(other.timestamp).getTime() <= time)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  for (const candidate of older) {
    const changes = parse(candidate.changesJson);
    if (changes && Object.keys(changes).some((key) => key in FIELD_LABELS)) return candidate;
  }
  return null;
}
