import fs from "fs";
import path from "path";
import AdmZip from "adm-zip";
import { prisma } from "../../lib/prisma";
import { baseRowSchema, ENTITIES, RowError } from "./entity-registry";

const UPLOADS_ROOT = path.join(process.cwd(), "uploads");

export interface EntityImportResult {
  key: string;
  label: string;
  created: number;
  updated: number;
  errors: RowError[];
}

export interface ParsedImport {
  entities: Record<string, unknown[]>;
  files: { relativePath: string; content: Buffer }[];
}

function isZipBuffer(buffer: Buffer): boolean {
  // "PK\x03\x04" zip local-file-header signature.
  return buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
}

/** Accepts either the full export ZIP (data.json + uploads/**) or a bare data.json file. */
export function parseImportFile(buffer: Buffer, originalName: string): ParsedImport {
  const looksLikeZip = originalName.toLowerCase().endsWith(".zip") || isZipBuffer(buffer);

  if (looksLikeZip) {
    const zip = new AdmZip(buffer);
    const dataEntry = zip.getEntry("data.json");
    if (!dataEntry) {
      throw new Error("Archive is missing data.json");
    }
    const manifest = JSON.parse(zip.readAsText(dataEntry));
    const files = zip
      .getEntries()
      .filter((entry) => !entry.isDirectory && entry.entryName.startsWith("uploads/"))
      .map((entry) => ({
        relativePath: entry.entryName.slice("uploads/".length),
        content: entry.getData(),
      }));
    return { entities: manifest.entities ?? {}, files };
  }

  const manifest = JSON.parse(buffer.toString("utf-8"));
  return { entities: manifest.entities ?? manifest, files: [] };
}

function errorMessageOf(err: unknown): string {
  return err instanceof Error ? err.message : "Unknown error";
}

export interface RunImportOptions {
  dryRun: boolean;
  entityKeys?: string[];
}

/**
 * Upserts every row, entity by entity, in registry (FK-safe) order, then links
 * many-to-many relations in a second pass. Each row is applied independently so
 * one bad row never blocks the rest — errors are collected and returned per row.
 *
 * Dry-run never writes: it only validates shape and classifies create-vs-update
 * by checking whether the id already exists.
 */
export async function runImport(parsed: ParsedImport, options: RunImportOptions): Promise<EntityImportResult[]> {
  const entities = options.entityKeys?.length
    ? ENTITIES.filter((e) => options.entityKeys!.includes(e.key))
    : ENTITIES;

  const results: EntityImportResult[] = [];

  for (const entity of entities) {
    const rawRows = (parsed.entities[entity.key] ?? []) as unknown[];
    const result: EntityImportResult = { key: entity.key, label: entity.label, created: 0, updated: 0, errors: [] };

    for (const raw of rawRows) {
      const check = baseRowSchema.safeParse(raw);
      if (!check.success) {
        result.errors.push({ message: check.error.issues.map((issue) => issue.message).join("; ") });
        continue;
      }
      const row = check.data as Record<string, unknown>;

      if (options.dryRun) {
        try {
          const exists = await entity.exists(prisma, row.id as string);
          if (exists) result.updated += 1;
          else result.created += 1;
        } catch (err) {
          result.errors.push({ id: row.id as string, message: errorMessageOf(err) });
        }
        continue;
      }

      try {
        const status = await entity.upsertScalar(prisma, row);
        if (status === "created") result.created += 1;
        else result.updated += 1;
      } catch (err) {
        result.errors.push({ id: row.id as string, message: errorMessageOf(err) });
      }
    }

    results.push(result);
  }

  if (!options.dryRun) {
    for (const entity of entities.filter((e) => e.linkRelations)) {
      const result = results.find((r) => r.key === entity.key);
      const rawRows = (parsed.entities[entity.key] ?? []) as unknown[];
      for (const raw of rawRows) {
        const check = baseRowSchema.safeParse(raw);
        if (!check.success) continue;
        try {
          await entity.linkRelations!(prisma, check.data as Record<string, unknown>);
        } catch (err) {
          result?.errors.push({ id: (check.data as Record<string, unknown>).id as string, message: `Relations: ${errorMessageOf(err)}` });
        }
      }
    }

    restoreFiles(parsed.files);
  }

  return results;
}

function restoreFiles(files: ParsedImport["files"]): void {
  for (const file of files) {
    // Guard against zip-slip: never write outside the uploads root.
    const destination = path.normalize(path.join(UPLOADS_ROOT, file.relativePath));
    if (!destination.startsWith(UPLOADS_ROOT)) continue;
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, file.content);
  }
}

