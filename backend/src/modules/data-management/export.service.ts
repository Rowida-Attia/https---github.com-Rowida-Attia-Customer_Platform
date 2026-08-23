import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { ENTITIES } from "./entity-registry";
import { toCsv } from "./csv.util";

const UPLOADS_ROOT = path.join(process.cwd(), "uploads");

/**
 * Builds a ZIP archive containing:
 *  - data.json: full relational bundle, used to round-trip an import
 *  - csv/<entity>.csv: one flattened CSV per entity, for viewing in Excel
 *  - uploads/**: copies of files referenced by exported rows (logos, attachments)
 */
export async function buildExportArchive(entityKeys?: string[]): Promise<Buffer> {
  const entities = entityKeys?.length ? ENTITIES.filter((e) => entityKeys.includes(e.key)) : ENTITIES;

  const zip = new AdmZip();
  const jsonBundle: Record<string, unknown[]> = {};
  const referencedFiles = new Set<string>();

  for (const entity of entities) {
    const rows = await entity.fetchExport();
    jsonBundle[entity.key] = rows;
    zip.addFile(`csv/${entity.key}.csv`, Buffer.from(toCsv(rows), "utf-8"));
    entity.collectFiles?.(rows, referencedFiles);
  }

  const manifest = {
    exportedAt: new Date().toISOString(),
    version: 1,
    entities: jsonBundle,
  };
  zip.addFile("data.json", Buffer.from(JSON.stringify(manifest, null, 2), "utf-8"));

  for (const relativePath of referencedFiles) {
    const absolutePath = path.join(UPLOADS_ROOT, relativePath);
    if (fs.existsSync(absolutePath)) {
      zip.addFile(`uploads/${relativePath}`, fs.readFileSync(absolutePath));
    }
  }

  return zip.toBuffer();
}
