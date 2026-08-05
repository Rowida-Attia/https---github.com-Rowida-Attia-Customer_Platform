export interface AuditLike {
  action: string;
  changesJson: string;
  timestamp: string;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  type: 'Type',
  email: 'Email',
  phone: 'Phone Number',
  totalRevenue: 'Total Revenue',
  successfulOpportunityRate: 'Successful Opportunity Rate',
  partnershipDurationMonths: 'Partnership Duration',
  strategicAlignment: 'Strategic Alignment',
  customerBudgetSize: 'Customer Budget Size',
  points: 'Points',
  classification: 'Classification',
};

function parse(changesJson: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(changesJson);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function attendeeName(changes: Record<string, unknown>): string {
  const attendee = changes['attendee'] as { name?: string } | undefined;
  return attendee?.name ? `“${attendee.name}”` : 'an attendee';
}

/**
 * Audits record the whole field snapshot at each change rather than old/new pairs, so
 * naming the fields that actually moved needs the previous snapshot for the same entity.
 * Callers pass the audit list they already have; when the previous snapshot isn't in it
 * the summary degrades to "Updated details" rather than claiming every field changed.
 */
export function summarizeAudit(audit: AuditLike, previous?: AuditLike | null): string {
  const changes = parse(audit.changesJson);
  if (!changes) return audit.action === 'CREATE' ? 'Created this business entity' : 'Updated details';

  if ('attendee' in changes) {
    const name = attendeeName(changes);
    if (audit.action === 'CREATE') return `Added attendee ${name}`;
    if (audit.action === 'DELETE') return `Removed attendee ${name}`;
    return `Updated attendee ${name}`;
  }

  if ('groups' in changes) {
    const groups = changes['groups'] as {
      added?: { name?: string }[];
      removed?: { name?: string }[];
    };
    const added = (groups.added ?? []).map((g) => g.name).filter(Boolean);
    const removed = (groups.removed ?? []).map((g) => g.name).filter(Boolean);
    if (added.length && !removed.length) return `Assigned to group ${added.join(', ')}`;
    if (removed.length && !added.length) return `Unassigned from group ${removed.join(', ')}`;
    if (added.length || removed.length) {
      const parts: string[] = [];
      if (added.length) parts.push(`added ${added.join(', ')}`);
      if (removed.length) parts.push(`removed ${removed.join(', ')}`);
      return `Updated groups (${parts.join('; ')})`;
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
    return `Classification changed from ${from} to ${to}`;
  }

  if (audit.action === 'CREATE') return 'Created this business entity';
  if (audit.action === 'DELETE') return 'Deleted this business entity';

  const keys = Object.keys(changes);
  if (keys.length === 1 && keys[0] === 'data') return 'Updated maintained data';

  const before = previous ? parse(previous.changesJson) : null;
  if (before) {
    const moved = keys
      .filter((key) => key in FIELD_LABELS)
      .filter((key) => JSON.stringify(changes[key]) !== JSON.stringify(before[key]))
      .map((key) => FIELD_LABELS[key]);
    if (moved.length > 0) return `Updated ${moved.join(', ')}`;
  }

  return 'Updated details';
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
