/** Generic object[] -> CSV serializer. Not used for import (JSON round-trips instead). */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";

  const columns = Array.from(
    rows.reduce((set, row) => {
      Object.keys(row).forEach((key) => set.add(key));
      return set;
    }, new Set<string>())
  );

  const escape = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    let str: string;
    if (value instanceof Date) str = value.toISOString();
    else if (Array.isArray(value)) str = value.join(";");
    else if (typeof value === "object") str = JSON.stringify(value);
    else str = String(value);
    if (/[",\n]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const header = columns.join(",");
  const lines = rows.map((row) => columns.map((column) => escape(row[column])).join(","));
  return [header, ...lines].join("\n");
}
