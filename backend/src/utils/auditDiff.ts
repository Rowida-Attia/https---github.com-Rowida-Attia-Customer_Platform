/** Build `{ before, after }` only for keys whose values actually changed. */
export function fieldDiffs<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
  keys: readonly (keyof T & string)[],
): Record<string, { before: unknown; after: unknown }> {
  const fields: Record<string, { before: unknown; after: unknown }> = {};
  for (const key of keys) {
    if (!(key in after)) continue;
    const prev = before[key] ?? null;
    const next = after[key] ?? null;
    if (JSON.stringify(prev) === JSON.stringify(next)) continue;
    fields[key] = { before: prev, after: next };
  }
  return fields;
}

/** Snapshot of after-values for consumers that still read top-level field keys. */
export function afterSnapshot(
  fields: Record<string, { before: unknown; after: unknown }>,
): Record<string, unknown> {
  const snap: Record<string, unknown> = {};
  for (const [key, pair] of Object.entries(fields)) {
    snap[key] = pair.after;
  }
  return snap;
}
